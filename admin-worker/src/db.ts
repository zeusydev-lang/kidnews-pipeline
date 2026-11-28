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
