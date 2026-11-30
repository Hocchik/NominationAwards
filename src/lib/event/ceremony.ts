import "server-only";
import type { StageCategory } from "@/components/ceremony/Stage";
import { prisma } from "@/lib/db";
import { finalistDisplay } from "@/lib/event/finalistDisplay";
import { finalistGuests } from "@/lib/event/nicknames";

/**
 * Las categorías que van a la ceremonia, en el orden de revelación definido en
 * Finalistas y con sus finalistas en orden alfabético. Lo usan /ceremonia y el
 * archivo descargable sin internet.
 */
export async function ceremonyCategories(eventId: string): Promise<StageCategory[]> {
  const categories = await prisma.category.findMany({
    where: { eventId, activeForVote: true },
    orderBy: [{ revealOrder: "asc" }, { sortOrder: "asc" }],
    include: { finalists: { orderBy: { displayName: "asc" } } },
  });
  const guests = await finalistGuests(eventId, categories);
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    type: c.type,
    framing: c.framing,
    finalists: c.finalists.map((f) => ({ id: f.id, name: f.displayName, ...finalistDisplay(f, guests, c.nomineeKind) })),
  }));
}
