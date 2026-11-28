import { lookupByIsbn } from "../src/lib/lookup/isbn-lookup";
async function main(){ for (const i of ["8490019029","9788490019023","0152047263"]) { const r=await lookupByIsbn(i); console.log(i, r.found? `${r.book?.title} cover=${r.book?.cover_url}` : r.message);} }
main();
