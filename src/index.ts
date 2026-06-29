import { setUser, readConfig } from "./config.js";
import { createUser, getUserByName, deleteAllUsers, getUsers, getUserById, User } from "./lib/db/queries/users.js";
import { createFeed, getFeedByUrl, getFeeds, getFeedsWithUsers, getFeedById, markFeedFetched, getNextFeedToFetch } from "./lib/db/queries/feeds.js";
import { 
  createFeedFollowWithDetails, 
  getFeedFollowsForUser, 
  getFeedFollowByUserAndFeed,
  deleteFeedFollowByUserAndFeedUrl 
} from "./lib/db/queries/feedFollows.js";
import { createPost, getPostsForUser, getPostByUrl } from "./lib/db/queries/posts.js";
import { Feed } from "./lib/db/schema.js";
import { fetchFeed } from "./lib/feed/fetch.js";

type CommandHandler = (cmdName: string, ...args: string[]) => Promise<void>;

type UserCommandHandler = (
  cmdName: string,
  user: User,
  ...args: string[]
) => Promise<void>;

type CommandsRegistry = {
  [key: string]: CommandHandler;
};

type middlewareLoggedIn = (handler: UserCommandHandler) => CommandHandler;

// Parse duration string to milliseconds
function parseDuration(durationStr: string): number {
  const regex = /^(\d+)(ms|s|m|h)$/;
  const match = durationStr.match(regex);
  
  if (!match) {
    throw new Error(`Invalid duration format: ${durationStr}. Use format like 1s, 1m, 1h, etc.`);
  }
  
  const value = parseInt(match[1]);
  const unit = match[2];
  
  switch (unit) {
    case 'ms':
      return value;
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    default:
      throw new Error(`Unknown time unit: ${unit}`);
  }
}

// Parse published date from various formats
function parsePublishedDate(dateStr: string): Date {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    // Try to handle RSS pubDate format
    const rssDate = new Date(dateStr);
    if (isNaN(rssDate.getTime())) {
      throw new Error(`Invalid date format: ${dateStr}`);
    }
    return rssDate;
  }
  return date;
}

// Middleware that checks if user is logged in
const middlewareLoggedIn: middlewareLoggedIn = (handler: UserCommandHandler) => {
  return async (cmdName: string, ...args: string[]): Promise<void> => {
    const config = readConfig();
    const currentUsername = config.currentUserName;
    
    if (!currentUsername) {
      throw new Error("No user logged in. Please login or register first.");
    }
    
    const user = await getUserByName(currentUsername);
    if (!user) {
      throw new Error(`User ${currentUsername} not found in database.`);
    }
    
    await handler(cmdName, user, ...args);
  };
};

function printFeed(feed: Feed, user: User): void {
  console.log(`Feed created successfully:`);
  console.log(`  ID: ${feed.id}`);
  console.log(`  Name: ${feed.name}`);
  console.log(`  URL: ${feed.url}`);
  console.log(`  Created At: ${feed.createdAt}`);
  console.log(`  Updated At: ${feed.updatedAt}`);
  console.log(`  User: ${user.name} (${user.id})`);
}

async function handlerRegister(cmdName: string, ...args: string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error("Username is required");
  }
  const username = args[0];
  
  // Check if user already exists
  const existingUser = await getUserByName(username);
  if (existingUser) {
    throw new Error(`User ${username} already exists`);
  }
  
  // Create the user
  const newUser = await createUser(username);
  console.log(`User created:`, newUser);
  
  // Set the current user in config
  setUser(username);
  console.log(`User set to: ${username}`);
}

async function handlerLogin(cmdName: string, ...args: string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error("Username is required");
  }
  const username = args[0];
  
  // Check if user exists
  const existingUser = await getUserByName(username);
  if (!existingUser) {
    throw new Error(`User ${username} does not exist`);
  }
  
  // Set the current user in config
  setUser(username);
  console.log(`User set to: ${username}`);
}

async function handlerReset(cmdName: string, ...args: string[]): Promise<void> {
  try {
    await deleteAllUsers();
    console.log("Database reset successfully - all users deleted");
  } catch (error) {
    console.error("Error resetting database:", error);
    process.exit(1);
  }
}

async function handlerUsers(cmdName: string, ...args: string[]): Promise<void> {
  const users = await getUsers();
  const config = readConfig();
  const currentUser = config.currentUserName;
  
  if (users.length === 0) {
    console.log("No users found");
    return;
  }
  
  for (const user of users) {
    const isCurrent = user.name === currentUser;
    console.log(`* ${user.name}${isCurrent ? " (current)" : ""}`);
  }
}

// Aggregation function
async function scrapeFeeds(): Promise<void> {
  try {
    const feed = await getNextFeedToFetch();
    
    if (!feed) {
      console.log("No feeds to fetch");
      return;
    }
    
    console.log(`\nFetching feed: ${feed.name} (${feed.url})`);
    
    const rssFeed = await fetchFeed(feed.url);
    console.log(`Found ${rssFeed.items.length} posts`);
    
    let newPosts = 0;
    let skippedPosts = 0;
    
    // Save posts to database
    for (const item of rssFeed.items) {
      try {
        // Check if post already exists
        const existingPost = await getPostByUrl(item.link);
        if (existingPost) {
          skippedPosts++;
          continue;
        }
        
        // Parse the published date
        const publishedAt = parsePublishedDate(item.pubDate);
        
        // Create the post
        await createPost(
          item.title,
          item.link,
          item.description,
          publishedAt,
          feed.id
        );
        newPosts++;
      } catch (error) {
        if (error instanceof Error) {
          console.error(`  Error saving post "${item.title}": ${error.message}`);
        } else {
          console.error(`  Error saving post "${item.title}": unknown error`);
        }
        skippedPosts++;
      }
    }
    
    console.log(`  New posts: ${newPosts}, Skipped (duplicates/errors): ${skippedPosts}`);
    
    // Mark feed as fetched
    await markFeedFetched(feed.id);
    console.log(`Feed ${feed.name} marked as fetched`);
    
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error scraping feed: ${error.message}`);
    } else {
      console.error("Error scraping feed: unknown error");
    }
  }
}

async function handlerAgg(cmdName: string, ...args: string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error("Time between requests is required. Usage: agg <duration> (e.g., 1s, 1m, 1h)");
  }
  
  const durationStr = args[0];
  const timeBetweenRequests = parseDuration(durationStr);
  
  // Format the duration for display
  let displayDuration = durationStr;
  if (timeBetweenRequests >= 60 * 60 * 1000) {
    displayDuration = `${timeBetweenRequests / (60 * 60 * 1000)}h`;
  } else if (timeBetweenRequests >= 60 * 1000) {
    displayDuration = `${timeBetweenRequests / (60 * 1000)}m`;
  } else if (timeBetweenRequests >= 1000) {
    displayDuration = `${timeBetweenRequests / 1000}s`;
  }
  
  console.log(`Collecting feeds every ${displayDuration}`);
  
  // Error handler function
  const handleError = (error: Error) => {
    console.error(`Error in aggregation loop: ${error.message}`);
  };
  
  // Run once immediately
  await scrapeFeeds().catch(handleError);
  
  // Set up interval
  const interval = setInterval(() => {
    scrapeFeeds().catch(handleError);
  }, timeBetweenRequests);
  
  // Wait for SIGINT to stop
  await new Promise<void>((resolve) => {
    process.on("SIGINT", () => {
      console.log("\nShutting down feed aggregator...");
      clearInterval(interval);
      resolve();
    });
  });
}

// User command handlers (require logged-in user)
async function handlerAddFeed(cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length < 2) {
    throw new Error("Both name and URL are required. Usage: addfeed <name> <url>");
  }
  
  const name = args[0];
  const url = args[1];
  
  // Check if feed already exists
  const existingFeed = await getFeedByUrl(url);
  if (existingFeed) {
    throw new Error(`Feed with URL ${url} already exists`);
  }
  
  // Create the feed
  const feed = await createFeed(name, url, user.id);
  
  // Print the feed
  printFeed(feed, user);
  
  // Auto-follow the feed
  const follow = await createFeedFollowWithDetails(user.id, feed.id);
  console.log(`\nAuto-following feed:`);
  console.log(`  Feed: ${follow.feedName}`);
  console.log(`  User: ${follow.userName}`);
}

async function handlerFeeds(cmdName: string, user: User, ...args: string[]): Promise<void> {
  const feedsWithUsers = await getFeedsWithUsers();
  
  if (feedsWithUsers.length === 0) {
    console.log("No feeds found");
    return;
  }
  
  console.log("All feeds:");
  for (const feed of feedsWithUsers) {
    console.log(`  * Name: ${feed.name}`);
    console.log(`    URL: ${feed.url}`);
    console.log(`    Added by: ${feed.userName || "Unknown user"}`);
    console.log(`    Added at: ${feed.createdAt}`);
    console.log(`    ID: ${feed.id}`);
    console.log("");
  }
}

async function handlerFollow(cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error("URL is required. Usage: follow <url>");
  }
  
  const url = args[0];
  
  // Find the feed by URL
  const feed = await getFeedByUrl(url);
  if (!feed) {
    throw new Error(`No feed found with URL: ${url}`);
  }
  
  // Check if already following
  const existingFollow = await getFeedFollowByUserAndFeed(user.id, feed.id);
  if (existingFollow) {
    throw new Error(`Already following feed: ${feed.name}`);
  }
  
  // Create the feed follow
  const follow = await createFeedFollowWithDetails(user.id, feed.id);
  
  console.log(`Feed followed successfully:`);
  console.log(`  Feed: ${follow.feedName}`);
  console.log(`  User: ${follow.userName}`);
  console.log(`  URL: ${follow.feedUrl}`);
}

async function handlerFollowing(cmdName: string, user: User, ...args: string[]): Promise<void> {
  // Get all feed follows for the user
  const follows = await getFeedFollowsForUser(user.id);
  
  if (follows.length === 0) {
    console.log(`You are not following any feeds yet.`);
    return;
  }
  
  console.log(`Feeds you are following:`);
  for (const follow of follows) {
    console.log(`  * ${follow.feedName}`);
    console.log(`    URL: ${follow.feedUrl}`);
    console.log(`    Followed at: ${follow.createdAt}`);
    console.log("");
  }
}

async function handlerUnfollow(cmdName: string, user: User, ...args: string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error("URL is required. Usage: unfollow <url>");
  }
  
  const url = args[0];
  
  try {
    const feedName = await deleteFeedFollowByUserAndFeedUrl(user.id, url);
    console.log(`Successfully unfollowed feed: ${feedName}`);
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Failed to unfollow feed");
  }
}

async function handlerBrowse(cmdName: string, user: User, ...args: string[]): Promise<void> {
  let limit = 2; // Default limit
  
  if (args.length > 0) {
    const parsed = parseInt(args[0]);
    if (!isNaN(parsed) && parsed > 0) {
      limit = parsed;
    } else {
      throw new Error("Limit must be a positive number");
    }
  }
  
  const posts = await getPostsForUser(user.id, limit);
  
  if (posts.length === 0) {
    console.log("No posts found for the feeds you're following.");
    return;
  }
  
  console.log(`Latest ${posts.length} posts from your feeds:`);
  for (const post of posts) {
    console.log(`\n  * Title: ${post.title}`);
    console.log(`    URL: ${post.url}`);
    console.log(`    Feed: ${post.feedName}`);
    console.log(`    Published: ${post.publishedAt}`);
    if (post.description) {
      console.log(`    Description: ${post.description.substring(0, 200)}${post.description.length > 200 ? '...' : ''}`);
    }
  }
}

function registerCommand(registry: CommandsRegistry, cmdName: string, handler: CommandHandler): void {
  registry[cmdName] = handler;
}

async function runCommand(registry: CommandsRegistry, cmdName: string, ...args: string[]): Promise<void> {
  const handler = registry[cmdName];
  if (!handler) {
    throw new Error(`Unknown command: ${cmdName}`);
  }
  await handler(cmdName, ...args);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.error("Error: Not enough arguments provided");
    process.exit(1);
  }

  const cmdName = args[0];
  const cmdArgs = args.slice(1);

  const registry: CommandsRegistry = {};
  registerCommand(registry, "register", handlerRegister);
  registerCommand(registry, "login", handlerLogin);
  registerCommand(registry, "reset", handlerReset);
  registerCommand(registry, "users", handlerUsers);
  registerCommand(registry, "agg", handlerAgg);
  
  // Register user-required commands with middleware
  registerCommand(
    registry,
    "addfeed",
    middlewareLoggedIn(handlerAddFeed),
  );
  registerCommand(
    registry,
    "feeds",
    middlewareLoggedIn(handlerFeeds),
  );
  registerCommand(
    registry,
    "follow",
    middlewareLoggedIn(handlerFollow),
  );
  registerCommand(
    registry,
    "following",
    middlewareLoggedIn(handlerFollowing),
  );
  registerCommand(
    registry,
    "unfollow",
    middlewareLoggedIn(handlerUnfollow),
  );
  registerCommand(
    registry,
    "browse",
    middlewareLoggedIn(handlerBrowse),
  );

  try {
    await runCommand(registry, cmdName, ...cmdArgs);
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error: ${error.message}`);
    } else {
      console.error("Error: An unknown error occurred");
    }
    process.exit(1);
  }
  
  process.exit(0);
}

main();
