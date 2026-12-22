"use client";

import Link from "next/link";

const groups = [
  { name: "Vehicles", slug: "vehicles", icon: "🚗", items: [
    { title: "Modern family SUV", price: "Demo price: GH₵ —", image: "photo-1519641471654-76ce0107ad1b", tag: "Cars & SUVs" },
    { title: "Commercial pickup truck", price: "Demo price: GH₵ —", image: "photo-1552519507-da3b142c6e3d", tag: "Pickup trucks" },
    { title: "Motorcycle for city travel", price: "Demo price: GH₵ —", image: "photo-1558981806-ec527fa84c39", tag: "Motorcycles" },
  ]},
  { name: "Property", slug: "property", icon: "🏠", items: [
    { title: "Contemporary family home", price: "Price on request", image: "photo-1600596542815-ffad4c1539a9", tag: "Houses" },
    { title: "Modern apartment interior", price: "Price on request", image: "photo-1600210492486-724fe5c67fb0", tag: "Apartments" },
    { title: "Commercial office space", price: "Price on request", image: "photo-1497366754035-f200968a6e72", tag: "Commercial property" },
  ]},
  { name: "Electronics", slug: "electronics", icon: "📱", items: [
    { title: "Smartphone", price: "Demo price: GH₵ —", image: "photo-1511707171634-5f897ff02aa9", tag: "Mobile phones" },
    { title: "Laptop computer", price: "Demo price: GH₵ —", image: "photo-1496181133206-80ce9b88a853", tag: "Laptops" },
    { title: "Home entertainment TV", price: "Demo price: GH₵ —", image: "photo-1593359677879-a4bb92f829d1", tag: "Televisions" },
  ]},
  { name: "Machinery", slug: "machinery", icon: "⚙️", items: [
    { title: "Industrial workshop equipment", price: "Price on request", image: "photo-1581092160562-40aa08e78837", tag: "Industrial machinery" },
    { title: "Construction excavator", price: "Price on request", image: "photo-1580901368919-7738efb0f87e", tag: "Construction equipment" },
    { title: "Generator equipment", price: "Price on request", image: "photo-1473341304170-971dccb5ac1e", tag: "Generators" },
  ]},
  { name: "Agriculture", slug: "agriculture", icon: "🌾", items: [
    { title: "Fresh farm produce", price: "Demo price: GH₵ —", image: "photo-1542838132-92c53300491e", tag: "Farm produce" },
    { title: "Tractor and farm equipment", price: "Price on request", image: "photo-1500382017468-9049fed747ef", tag: "Farm machinery" },
    { title: "Poultry farming supplies", price: "Price on request", image: "photo-1548550023-2bdb3c5beed7", tag: "Livestock & supplies" },
  ]},
  { name: "Services", slug: "services", icon: "🛠️", items: [
    { title: "Professional building services", price: "Request a quote", image: "photo-1504307651254-35680f356dfd", tag: "Construction" },
    { title: "Creative design services", price: "Request a quote", image: "photo-1460925895917-afdab827c52f", tag: "Graphic design" },
    { title: "Delivery and logistics", price: "Request a quote", image: "photo-1519003722824-194d4455a60c", tag: "Transport" },
  ]},
  { name: "Fashion", slug: "fashion", icon: "👗", items: [
    { title: "Contemporary fashion collection", price: "Demo price: GH₵ —", image: "photo-1483985988355-763728e1935b", tag: "Clothing" },
    { title: "Shoes and accessories", price: "Demo price: GH₵ —", image: "photo-1542291026-7eec264c27ff", tag: "Shoes" },
    { title: "Bags and personal accessories", price: "Demo price: GH₵ —", image: "photo-1584917865442-de89df76afd3", tag: "Bags" },
  ]},
  { name: "Home & Garden", slug: "home-garden", icon: "🪴", items: [
    { title: "Living room furniture", price: "Demo price: GH₵ —", image: "photo-1555041469-a586c61ea9bc", tag: "Furniture" },
    { title: "Kitchen appliances", price: "Demo price: GH₵ —", image: "photo-1556911220-e15b29be8c8f", tag: "Kitchen equipment" },
    { title: "Garden and outdoor supplies", price: "Demo price: GH₵ —", image: "photo-1416879595882-3373a0480b5b", tag: "Garden equipment" },
  ]},
  { name: "Jobs & Business", slug: "jobs-business", icon: "💼", items: [
    { title: "Business opportunity", price: "Details on request", image: "photo-1497366811353-6870744d04b2", tag: "Business opportunities" },
    { title: "Professional career opportunity", price: "See listing details", image: "photo-1521737711867-e3b97375f902", tag: "Jobs" },
    { title: "Retail and franchise opportunity", price: "Details on request", image: "photo-1441986300917-64674bd600d8", tag: "Franchises" },
  ]},
];

function photoUrl(id: string) {
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=480&q=68`;
}

export default function CategoryShowcase() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-3xl">
        <p className="text-sm font-black uppercase tracking-widest text-blue-700">Explore the marketplace</p>
        <h2 className="mt-2 text-3xl font-black text-slate-900">Discover what you can buy and sell</h2>
        <p className="mt-2 text-slate-600">Preview examples across every category. These are illustrative demo cards, not live seller advertisements. Real seller listings appear separately when published.</p>
      </div>
      <div className="space-y-10">
        {groups.map((group) => (
          <div key={group.slug}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-xl font-black text-slate-900">{group.icon} {group.name}</h3>
              <Link href={`/categories/${group.slug}`} className="text-sm font-bold text-blue-700 hover:underline">Browse category →</Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
              {group.items.map((item) => (
                <article key={item.title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="relative aspect-[4/3] bg-slate-100">
                    <img src={photoUrl(item.image)} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
                    <span className="absolute left-2 top-2 rounded-full bg-slate-950/75 px-2 py-1 text-[10px] font-black text-white">DEMO PREVIEW</span>
                  </div>
                  <div className="p-3 sm:p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">{item.tag}</p>
                    <h4 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold text-slate-900">{item.title}</h4>
                    <p className="mt-2 text-xs font-semibold text-slate-500">{item.price}</p>
                    <Link href="/sell" className="mt-3 inline-flex w-full justify-center rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800">Create a listing like this</Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
