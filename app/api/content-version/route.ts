import { contentVersion, publishedContent, contentHref } from "../../../lib/notes";
import snapshot from "../../../lib/content/notion-snapshot.json";
export const dynamic = "force-static";
export function GET() {
  return Response.json({ enabled: snapshot.enabled, version: contentVersion, revision: process.env.PUBLISH_REVISION || "local", paths: publishedContent.map(contentHref), posts: publishedContent.map(({ pageId, slug, kind }) => ({ pageId, slug, kind })) });
}
