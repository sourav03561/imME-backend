import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  activityRecordSchema,
  computeAnalytics,
  interpretActivityDescription,
  languageSchema,
  normalizeActivityForSleep,
  syncActivitiesSchema,
} from '@imme/shared';
import { db } from '../db/index.js';
import { activities, activityPeople } from '../db/schema.js';

export async function activitiesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/activities', { preHandler: [app.authenticate] }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const rows = await db
      .select({ activity: activities, person: activityPeople })
      .from(activities)
      .leftJoin(activityPeople, eq(activityPeople.activityId, activities.id))
      .where(and(eq(activities.userId, req.user.sub), isNull(activities.deletedAt)))
      .orderBy(desc(activities.startAt), desc(activities.id), activityPeople.id);

    type Row = (typeof rows)[number];
    const groups = new Map<string, { activity: Row['activity']; people: unknown[] }>();
    for (const { activity, person } of rows) {
      let group = groups.get(activity.id);
      if (!group) {
        group = { activity, people: [] };
        groups.set(activity.id, group);
      }
      if (person) {
        group.people.push({
          id: person.id,
          name: person.nameOrIdentifier,
          relationship: person.relationship,
          notes: person.notes,
        });
      }
    }

    return {
      activities: Array.from(groups.values(), ({ activity, people }) =>
        activityRecordSchema.parse({
          ...activity,
          name: activity.name ?? undefined,
          clarification: activity.clarification ?? undefined,
          aiSuggestedZone: activity.aiSuggestedZone ?? undefined,
          aiExplanation: activity.aiExplanation ?? undefined,
          contributions: { i: activity.weighingI, m: activity.weighingM },
          createdAt: activity.createdAt.toISOString(),
          updatedAt: activity.updatedAt.toISOString(),
          people,
        })
      ),
    };
  });

  app.post('/activities/interpret', { preHandler: [app.authenticate] }, async (req, reply) => {
    const body = z
      .object({
        text: z.string().min(1).max(2000),
        clarificationRole: z.string().max(160).optional(),
        language: languageSchema.default('english'),
      })
      .safeParse(req.body);

    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
    return interpretActivityDescription(
      body.data.text,
      body.data.clarificationRole,
      body.data.language
    );
  });

  app.post('/sync/activities', { preHandler: [app.authenticate] }, async (req, reply) => {
    const parsed = syncActivitiesSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const userId = req.user.sub;

    for (const rawAct of parsed.data.activities) {
      const act = normalizeActivityForSleep(rawAct);
      const startAt = new Date(`${act.date}T${act.startTime}:00Z`);
      const endAt = new Date(`${act.endDate}T${act.endTime}:00Z`);

      await db
        .insert(activities)
        .values({
          id: act.id,
          userId,
          status: act.status,
          name: act.name ?? null,
          description: act.description,
          clarification: act.clarification ?? null,
          developmentalZone: act.developmentalZone,
          aiSuggestedZone: act.aiSuggestedZone ?? null,
          aiExplanation: act.aiExplanation ?? null,
          date: act.date,
          startTime: act.startTime,
          endTime: act.endTime,
          followingDay: act.followingDay,
          endDate: act.endDate,
          startAt,
          endAt,
          durationMinutes: act.durationMinutes,
          isSleep: act.isSleep,
          peopleMode: act.peopleMode,
          environment: act.environment,
          cms1: act.cms1,
          cms2: act.cms2,
          cms3: act.cms3,
          cms4: act.cms4,
          cms5: act.cms5,
          cms6: act.cms6,
          cms6Spectrum: act.cms6Spectrum ?? null,
          weighingI: act.contributions?.i ?? null,
          weighingM: act.contributions?.m ?? null,
          notes: act.notes,
        })
        .onConflictDoUpdate({
          target: activities.id,
          set: {
            status: act.status,
            name: act.name ?? null,
            description: act.description,
            developmentalZone: act.developmentalZone,
            date: act.date,
            startTime: act.startTime,
            endTime: act.endTime,
            followingDay: act.followingDay,
            endDate: act.endDate,
            startAt,
            endAt,
            durationMinutes: act.durationMinutes,
            isSleep: act.isSleep,
            peopleMode: act.peopleMode,
            environment: act.environment,
            cms1: act.cms1,
            cms2: act.cms2,
            cms3: act.cms3,
            cms4: act.cms4,
            cms5: act.cms5,
            cms6: act.cms6,
            cms6Spectrum: act.cms6Spectrum ?? null,
            weighingI: act.contributions?.i ?? null,
            weighingM: act.contributions?.m ?? null,
            notes: act.notes,
            updatedAt: new Date(),
          },
        });

      await db.delete(activityPeople).where(eq(activityPeople.activityId, act.id));
      if (!act.isSleep && act.people.length > 0) {
        await db.insert(activityPeople).values(
          act.people.map((p) => ({
            id: p.id,
            activityId: act.id,
            nameOrIdentifier: p.name,
            relationship: p.relationship,
            notes: p.notes,
          }))
        );
      }
    }

    if (parsed.data.deletedIds.length > 0) {
      await db
        .update(activities)
        .set({ deletedAt: new Date() })
        .where(and(eq(activities.userId, userId), inArray(activities.id, parsed.data.deletedIds)));
    }

    const activeRows = await db.query.activities.findMany({
      where: and(eq(activities.userId, userId), isNull(activities.deletedAt)),
    });

    return {
      syncedCount: parsed.data.activities.length,
      deletedCount: parsed.data.deletedIds.length,
      serverActivityCount: activeRows.length,
    };
  });

  app.get('/intelligence/summary', { preHandler: [app.authenticate] }, async (req) => {
    const userId = req.user.sub;
    const rows = await db.query.activities.findMany({
      where: and(eq(activities.userId, userId), isNull(activities.deletedAt), eq(activities.status, 'saved')),
    });
    const normalized = rows.map((r) =>
      normalizeActivityForSleep({
        id: r.id,
        status: 'saved',
        name: r.name ?? undefined,
        description: r.description,
        developmentalZone: r.developmentalZone as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
        date: r.date,
        startTime: r.startTime,
        endTime: r.endTime,
        followingDay: r.followingDay,
        endDate: r.endDate,
        durationMinutes: r.durationMinutes,
        isSleep: r.isSleep,
        peopleMode: (r.peopleMode as 'alone' | 'with-others' | null) ?? null,
        people: [],
        environment: r.environment as { placeName: string; type: 'Indoor' | 'Outdoor' | 'Virtual' | 'Mixed' | null; surroundings: string },
        cms1: r.cms1 as ('Brain' | 'Mind' | 'Body')[],
        cms2: r.cms2 as { childlike: number; teenlike: number; adultlike: number; touched: boolean },
        cms3: r.cms3 as 'Play' | 'Work' | 'Rest' | 'Sleep' | null,
        cms4: r.cms4 as { selected: ('Sound' | 'Scent' | 'Sight' | 'Taste' | 'Touch')[]; unanswered: boolean },
        cms5: r.cms5 as Record<'happy' | 'sad' | 'scared' | 'angry', number | null>,
        cms6: r.cms6 as ('mindLESS' | 'MINDfull')[],
        cms6Spectrum: r.cms6Spectrum,
        contributions: { i: r.weighingI, m: r.weighingM },
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })
    );

    return computeAnalytics(normalized);
  });
}
