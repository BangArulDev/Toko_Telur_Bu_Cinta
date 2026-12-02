import Preview from "../../src/ui/Preview";
import { paths, pageForPath } from "../../src/ui/routes";
import { mockData } from "../../src/ui/mock-data";

export const dynamicParams = false;
export function generateStaticParams() {
  return [...Object.values(paths).filter(path => path !== "/").map(path => ({ slug: path.slice(1).split("/") })), ...mockData.products.map(p => ({ slug: ["produk", p.id] }))];
}
export default async function Page({ params }) {
  const { slug } = await params;
  return <Preview initialPage={pageForPath(`/${slug.join("/")}`)} initialProductId={slug[1] || ""} />;
}
