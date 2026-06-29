import { db } from "../index.js";
import { feeds, users } from "../schema.js";
import { eq, desc, sql } from "drizzle-orm";

export async function createFeed(name: string, url: string, userId: string) {
  const [result] = await db.insert(feeds).values({ 
    name: name, 
    url: url, 
    userId: userId 
  }).returning();
  return result;
}

export async function getFeedByUrl(url: string) {
  const [result] = await db.select().from(feeds).where(eq(feeds.url, url));
  return result;
}

export async function getFeeds() {
  const result = await db.select().from(feeds);
  return result;
}

export async function getFeedsWithUsers() {
  const result = await db
    .select({
      id: feeds.id,
      name: feeds.name,
      url: feeds.url,
      createdAt: feeds.createdAt,
      updatedAt: feeds.updatedAt,
      userId: feeds.userId,
      userName: users.name,
    })
    .from(feeds)
    .leftJoin(users, eq(feeds.userId, users.id))
    .orderBy(feeds.createdAt);
  return result;
}

export async function getFeedById(id: string) {
  const [result] = await db.select().from(feeds).where(eq(feeds.id, id));
  return result;
}

export async function markFeedFetched(feedId: string) {
  const now = new Date();
  const [result] = await db
    .update(feeds)
    .set({ 
      lastFetchedAt: now,
      updatedAt: now 
    })
    .where(eq(feeds.id, feedId))
    .returning();
  return result;
}

export async function getNextFeedToFetch() {
  const [result] = await db
    .select()
    .from(feeds)
    .orderBy(sql`${feeds.lastFetchedAt} NULLS FIRST`, feeds.updatedAt)
    .limit(1);
  return result;
}
