import { fetchBooks } from "@/lib/books";
import { Bookshelf } from "@/components/Bookshelf";

export const dynamic = "force-dynamic";

export default async function Page() {
  const books = await fetchBooks();
  return <Bookshelf initialBooks={books} />;
}
