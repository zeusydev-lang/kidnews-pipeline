/** Database reads for the admin page, with the kidnews_admin login.
 *
 * Same queries as the Admin section of core/stories.py. The login itself can
 * only read stories and change status / review_notes, so a bug here can't
 * edit story text, insert or delete.
 *
 * Column types as the Neon driver returns them: bigint ids and numeric
 * reading_level as strings, jsonb as objects, timestamps as Date.
 */

import { neon } from "@neondatabase/serverless";

export type Row = Record<string, any>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

export const STATUSES = ["draft", "approved", "rejected", "published"] as const;
export type Status = (typeof STATUSES)[number];

export function neonQuery(connectionString: string): Query {
  const sql = neon(connectionString);
  return (text, params = []) => sql.query(text, params) as Promise<Row[]>;
}

const LIST_COLUMNS = `
    id, status, kid_title, title, slug, topic, reading_level, source_url,
    fetched_on, approved_at, published_at, review_notes`;

/** Stories for the list page, newest first, without long text fields. */
export function listStories(q: Query, limit = 1000): Promise<Row[]> {
  return q(`select ${LIST_COLUMNS} from stories order by id desc limit $1`, [limit]);
}

/** One story with every field, its publisher name and quiz, or null. */
export async function getStory(q: Query, id: number): Promise<Row | null> {
  const rows = await q(
    `select s.*, p.name as publisher_name, qz.questions
       from stories s
       join publishers p on p.id = s.publisher_id
       left join quizzes qz on qz.story_id = s.id
      where s.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** Check results for one story, in the order they were saved. */
export function getEvalResults(q: Query, storyId: number): Promise<Row[]> {
  return q(
    `select check_name, passed, details, judge_model, run_at
       from eval_runs where story_id = $1 order by id`,
    [storyId],
  );
}

// --- Status changes ----------------------------------------------------------
// Same rules as approve / reject in core/stories.py. The database decides
// too: the status trigger (migration 002) and the column grants (003).

export class StoryNotFound extends Error {}
export class InvalidStatusChange extends Error {}

export const REASON_MAX = 2000;

async function explainNoChange(q: Query, id: number, action: string): Promise<never> {
  const rows = await q("select status from stories where id = $1", [id]);
  if (!rows.length) throw new StoryNotFound(`No story ${id}.`);
  throw new InvalidStatusChange(`Can't ${action} story ${id}: it is ${rows[0].status}.`);
}

/** draft -> approved. approved_at is set by the database. */
export async function approve(q: Query, id: number): Promise<void> {
  let rows: Row[];
  try {
    rows = await q(
      "update stories set status = 'approved' where id = $1 and status = 'draft' returning id",
      [id],
    );
  } catch (err) {
    if ((err as { code?: string })?.code === "23514") {
      throw new InvalidStatusChange(`Story ${id} is missing content needed to approve.`);
    }
    throw err;
  }
  if (!rows.length) await explainNoChange(q, id, "approve");
}

/** draft -> rejected, saving the reason in review_notes. */
export async function reject(q: Query, id: number, reason: string): Promise<void> {
  const trimmed = reason.trim();
  if (!trimmed) throw new RangeError("A reason is required to reject a story.");
  if (trimmed.length > REASON_MAX) throw new RangeError(`Keep the reason under ${REASON_MAX} characters.`);
  const rows = await q(
    `update stories set status = 'rejected', review_notes = $1
      where id = $2 and status = 'draft'
     returning id`,
    [trimmed, id],
  );
  if (!rows.length) await explainNoChange(q, id, "reject");
}
