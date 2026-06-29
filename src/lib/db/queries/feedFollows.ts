import { db } from "../index.js";
import { feedFollows, users, feeds } from "../schema.js";
import { eq, and } from "drizzle-orm";

export async function createFeedFollow(userId: string, feedId: string) {
  const [result] = await db.insert(feedFollows).values({
    userId: userId,
    feedId: feedId,
  }).returning();
  return result;
}

export async function createFeedFollowWithDetails(userId: string, feedId: string) {
  const follow = await createFeedFollow(userId, feedId);
  
  // Get the user and feed details
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const [feed] = await db.select().from(feeds).where(eq(feeds.id, feedId));
  
  return {
    ...follow,
    userName: user.name,
    feedName: feed.name,
    feedUrl: feed.url,
  };
}

export async function getFeedFollowsForUser(userId: string) {
  const result = await db
    .select({
      id: feedFollows.id,
      createdAt: feedFollows.createdAt,
      updatedAt: feedFollows.updatedAt,
      userId: feedFollows.userId,
      feedId: feedFollows.feedId,
      userName: users.name,
      feedName: feeds.name,
      feedUrl: feeds.url,
    })
    .from(feedFollows)
    .leftJoin(users, eq(feedFollows.userId, users.id))
    .leftJoin(feeds, eq(feedFollows.feedId, feeds.id))
    .where(eq(feedFollows.userId, userId));
  return result;
}

export async function getFeedFollowByUserAndFeed(userId: string, feedId: string) {
  const [result] = await db
    .select()
    .from(feedFollows)
    .where(
      and(
        eq(feedFollows.userId, userId),
        eq(feedFollows.feedId, feedId)
      )
    );
  return result;
}

export async function deleteFeedFollowByUserAndFeedId(userId: string, feedId: string) {
  const [result] = await db
    .delete(feedFollows)
    .where(
      and(
        eq(feedFollows.userId, userId),
        eq(feedFollows.feedId, feedId)
      )
    )
    .returning();
  return result;
}

export async function deleteFeedFollowByUserAndFeedUrl(userId: string, feedUrl: string) {
  // First get the feed by URL
  const [feed] = await db.select().from(feeds).where(eq(feeds.url, feedUrl));
  if (!feed) {
    throw new Error(`No feed found with URL: ${feedUrl}`);
  }
  
  // Then delete the follow record
  const [result] = await db
    .delete(feedFollows)
    .where(
      and(
        eq(feedFollows.userId, userId),
        eq(feedFollows.feedId, feed.id)
      )
    )
    .returning();
  
  if (!result) {
    throw new Error(`You are not following the feed: ${feed.name}`);
  }
  
  // Return the feed name for success message
  return feed.name;
}
