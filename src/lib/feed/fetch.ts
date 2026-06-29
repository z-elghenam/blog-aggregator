import { XMLParser } from "fast-xml-parser";
import { RSSFeed, RSSItem } from "./types.js";

export async function fetchFeed(feedURL: string): Promise<RSSFeed> {
  try {
    // Fetch the feed data
    const response = await fetch(feedURL, {
      headers: {
        "User-Agent": "gator"
      }
    });
    
    if (!response.ok) {
      throw new Error(`Failed to fetch feed: ${response.status} ${response.statusText}`);
    }
    
    const xmlString = await response.text();
    
    // Parse the XML
    const parser = new XMLParser({
      processEntities: false
    });
    
    const parsedData = parser.parse(xmlString);
    
    // Verify channel exists
    if (!parsedData.rss || !parsedData.rss.channel) {
      throw new Error("Invalid RSS feed: missing channel field");
    }
    
    const channel = parsedData.rss.channel;
    
    // Extract metadata - ensure fields exist
    const title = channel.title || "Untitled Feed";
    const link = channel.link || "";
    const description = channel.description || "";
    
    // Extract feed items
    let items: RSSItem[] = [];
    
    if (channel.item) {
      // Check if item is an array or single object
      const itemArray = Array.isArray(channel.item) ? channel.item : [channel.item];
      
      for (const item of itemArray) {
        // Skip items with missing required fields
        if (!item.title || !item.link || !item.description || !item.pubDate) {
          console.warn("Skipping item with missing fields:", item);
          continue;
        }
        
        items.push({
          title: item.title,
          link: item.link,
          description: item.description,
          pubDate: item.pubDate
        });
      }
    }
    
    return {
      title,
      link,
      description,
      items
    };
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to fetch feed: ${error.message}`);
    }
    throw new Error("Failed to fetch feed: unknown error");
  }
}
