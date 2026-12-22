import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  FileDown,
  FileText,
  Home,
  Layers,
  MapPin,
  Maximize2,
  Ruler,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { SafeImg } from '@/components/SafeImg';
import { ProjectEnquiryForm } from '@/components/ProjectEnquiryForm';
import { EnquiryFormModal } from '@/components/EnquiryFormModal';
import { ProjectFloorPlansTabs } from '@/components/ProjectFloorPlansTabs';
import { ProjectNeighbourhoodMap } from '@/components/ProjectNeighbourhoodMap';
import { ProjectImageSlider } from '@/components/ProjectImageSlider';
import { fetchPublicProjectBySlug, formatPossessionDate } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await fetchPublicProjectBySlug(slug);
  if (!project) return { title: 'Project Not Found' };
  const title = `${project.name} in ${project.locality}`;
  const ogImage = project.imageUrl || '/images/hero-alwar-palace.jpg';
  return {
    title,
    description: project.description,
    alternates: { canonical: `/projects/${project.slug}` },
    openGraph: {
      title,
      description: project.description,
      url: `/projects/${project.slug}`,
      images: [{ url: ogImage, alt: project.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: project.description,
      images: [ogImage],
    },
  };
}

const SECTION_TABS = [
  { label: 'Overview/Home', href: '#overview' },
  { label: 'About Project', href: '#about' },
  { label: 'Floor Plan', href: '#floor-plan' },
  { label: 'Tour This Project', href: '#tour' },
  { label: 'Amenities', href: '#amenities' },
  { label: 'Brochure', href: '#brochure' },
  { label: 'About Builder', href: '#builder' },
  { label: 'Locality', href: '#locality' },
];

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = await fetchPublicProjectBySlug(slug);
  if (!project) notFound();

  const images = project.reference_images?.length ? project.reference_images : [project.imageUrl];
  const lastUpdated = project.updated_at
    ? new Date(project.updated_at).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Recent';

  const mapQuery =
    project.location_lat && project.location_long
      ? `${project.location_lat},${project.location_long}`
      : encodeURIComponent(`${project.name}, ${project.locality}, Rajasthan`);

  const specs = project.specifications || {};

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        {/* Top Project Header + Hero Gallery + 4-Col Highlights */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
            {/* Breadcrumb & Last Updated */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <nav className="font-semibold text-slate-500 flex items-center gap-1.5 min-w-0 max-w-full whitespace-nowrap">
                <Link href="/" className="text-[#D7191F] hover:underline shrink-0">Home</Link>
                <span className="shrink-0">›</span>
                <Link href="/projects" className="text-[#D7191F] hover:underline shrink-0">Projects</Link>
                <span className="shrink-0">›</span>
                <span className="text-slate-700 truncate">{project.name}</span>
              </nav>
              <span className="text-slate-400 font-medium">Last updated: {lastUpdated}</span>
            </div>

            {/* Title + Price + Contact Developer */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                    {project.name}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#D7191F]/10 text-[#D7191F] text-[11px] font-bold">
                    {project.badge}
                  </span>
                </div>
                {project.builder_name && (
                  <p className="text-xs font-semibold text-slate-600 mt-1">
                    By <span className="text-[#D7191F] font-bold">{project.builder_name}</span>
                  </p>
                )}
                <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
                  {project.locality}, Rajasthan, India
                </p>
              </div>

              <div className="flex flex-col items-start md:items-end gap-2">
                <div className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {project.startingPrice}
                </div>
                <p className="text-[11px] text-slate-500">
                  Price excludes maintenance, floor rise &amp; statutory taxes.
                </p>
                  <a
                    href="#contact-seller"
                    className="px-5 py-2 rounded-lg bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm transition-colors"
                  >
                    Talk to Developer
                  </a>
              </div>
            </div>

            {/* 3-Photo Hero Gallery with Interactive Slider */}
            <ProjectImageSlider projectName={project.name} images={images} />

            {/* 4-Column Highlights Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
              <div className="rounded-xl bg-[#F7F7F8] border border-slate-200/70 px-3 py-2.5 text-center flex flex-col justify-center">
                <div className="text-[11px] text-slate-500 font-semibold">Configurations</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 mt-0.5 leading-snug">
                  {project.config}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F8] border border-slate-200/70 px-3 py-2.5 text-center flex flex-col justify-center">
                <div className="text-[11px] text-slate-500 font-semibold">Possession Date</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 mt-0.5 leading-snug">
                  {formatPossessionDate(project.possession_date) || project.statusText}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F8] border border-slate-200/70 px-3 py-2.5 text-center flex flex-col justify-center">
                <div className="text-[11px] text-slate-500 font-semibold">Price Range</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 mt-0.5 leading-snug">
                  {project.startingPrice}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F8] border border-slate-200/70 px-3 py-2.5 text-center flex flex-col justify-center">
                <div className="text-[11px] text-slate-500 font-semibold">Sizes</div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 mt-0.5 leading-snug">
                  {project.areaRange}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sticky Section Navigation */}
        <div className="sticky top-14 sm:top-20 z-30 bg-white border-b border-slate-200 shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-6 overflow-x-auto text-xs font-bold text-slate-600">
            {SECTION_TABS.map((t) => (
              <a
                key={t.href}
                href={t.href}
                className="py-3.5 whitespace-nowrap border-b-2 border-transparent hover:border-[#D7191F] hover:text-[#D7191F] transition-colors"
              >
                {t.label}
              </a>
            ))}
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 Columns */}
            <div className="lg:col-span-8 space-y-6">
              {/* 1. Overview 3x3 Grid */}
              <div id="overview" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5 shadow-sm scroll-mt-24">
                <h2 className="text-lg font-extrabold text-slate-900">{project.name} Overview</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div className="flex items-start gap-3">
                    <Maximize2 className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Project Area</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.total_area || '—'}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Ruler className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Sizes</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.areaRange}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Building2 className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Project Size (Units)</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.total_units || '—'}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Launch Date</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.launching_date || '—'}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Category</div>
                      <div className="text-xs font-extrabold text-slate-900">
                        {project.category || 'Residential'} • {project.property_type || 'Apartment'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Possession Date</div>
                      <div className="text-xs font-extrabold text-slate-900">{formatPossessionDate(project.possession_date) || '—'}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Layers className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Configurations</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.config}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <FileText className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Rera Id</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.rera_number || 'RERA Applied'}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Home className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">Possession Status</div>
                      <div className="text-xs font-extrabold text-slate-900">{project.statusText}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. About Project */}
              <div id="about" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3 shadow-sm scroll-mt-24">
                <h2 className="text-lg font-extrabold text-slate-900">About {project.name}</h2>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {project.description}
                </p>
              </div>

              {/* 3. Interactive Price & Floor Plan */}
              <ProjectFloorPlansTabs
                projectName={project.name}
                plans={project.flors_data || []}
              />

              {/* 4. Tour This Project Images */}
              <div id="tour" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm scroll-mt-24">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Tour {project.name} Images &amp; Gallery
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {images.map((img, i) => (
                    <div key={i} className="rounded-2xl overflow-hidden border border-slate-200 aspect-video bg-slate-100">
                      <SafeImg
                        src={img}
                        fallbackSrc="/images/prop-apartment.svg"
                        alt={`${project.name} gallery ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Interior & Amenities */}
              <div id="amenities" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5 shadow-sm scroll-mt-24">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {project.name} Interior, Specifications &amp; Amenities
                </h2>

                {Object.keys(specs).length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {specs.flooring && (
                      <div className="p-3.5 rounded-2xl bg-[#F7F7F8]">
                        <div className="text-[11px] font-bold uppercase text-slate-400">Flooring</div>
                        <div className="text-xs font-extrabold text-slate-900 mt-0.5">{specs.flooring}</div>
                      </div>
                    )}
                    {specs.fittings && (
                      <div className="p-3.5 rounded-2xl bg-[#F7F7F8]">
                        <div className="text-[11px] font-bold uppercase text-slate-400">Fittings</div>
                        <div className="text-xs font-extrabold text-slate-900 mt-0.5">{specs.fittings}</div>
                      </div>
                    )}
                    {specs.walls && (
                      <div className="p-3.5 rounded-2xl bg-[#F7F7F8]">
                        <div className="text-[11px] font-bold uppercase text-slate-400">Walls</div>
                        <div className="text-xs font-extrabold text-slate-900 mt-0.5">{specs.walls}</div>
                      </div>
                    )}
                    {specs.furnished_type && (
                      <div className="p-3.5 rounded-2xl bg-[#F7F7F8]">
                        <div className="text-[11px] font-bold uppercase text-slate-400">Furnishing</div>
                        <div className="text-xs font-extrabold text-slate-900 mt-0.5">{specs.furnished_type}</div>
                      </div>
                    )}
                  </div>
                )}

                {project.nearby_facilities && project.nearby_facilities.length > 0 && (
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
                      Nearby Facilities &amp; Conveniences
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {project.nearby_facilities.map((fac) => (
                        <span
                          key={fac}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {fac}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. Brochure */}
              <div id="brochure" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm scroll-mt-24">
                <h2 className="text-lg font-extrabold text-slate-900">{project.name} Brochure</h2>
                <div className="rounded-2xl border border-slate-200 bg-[#F7F7F8] p-6 flex flex-col items-center text-center gap-3">
                  <SafeImg
                    src={images[0]}
                    fallbackSrc="/images/prop-apartment.svg"
                    alt={`${project.name} Brochure Preview`}
                    className="w-full max-w-md h-52 object-cover rounded-2xl shadow-sm"
                  />
                  {project.brochre_image ? (
                    <a
                      href={project.brochre_image}
                      download
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm"
                    >
                      <FileDown className="w-4 h-4" />
                      Download Brochure
                    </a>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs text-slate-600 max-w-[60ch]">
                        Download the quick project fact sheet below, or request the full developer PDF brochure directly via WhatsApp / Advisor.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <a
                          href={`data:text/plain;charset=utf-8,${encodeURIComponent(
                            [
                              `${project.name} — Propira Project Fact Sheet`,
                              `Location: ${project.locality || 'Alwar, Rajasthan'}`,
                              `Starting Price: ${project.startingPrice || 'On Request'}`,
                              `Configurations: ${project.config || 'Available on request'}`,
                              project.rera_number ? `RERA: ${project.rera_number}` : '',
                              project.builder_name ? `Developer: ${project.builder_name}` : '',
                              '',
                              'Verified by Propira.com | support@propira.com',
                            ]
                              .filter(Boolean)
                              .join('\n')
                          )}`}
                          download={`${project.slug || 'project'}-brochure.txt`}
                          className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm"
                        >
                          <FileDown className="w-4 h-4" />
                          Download Fact Sheet
                        </a>
                        <a
                          href="#contact-seller?request=brochure"
                          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold"
                        >
                          Request Full Developer PDF
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 7. Developer Information */}
              {project.builder_name && (
                <div id="builder" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm scroll-mt-24">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {project.builder_name} Developer Information
                  </h2>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center shrink-0">
                      <UserRound className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-base font-extrabold text-slate-900">{project.builder_name}</div>
                      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                        {project.builder_est_year && (
                          <span>Established: <strong>{project.builder_est_year}</strong></span>
                        )}
                        <span>
                          Total Projects: <strong>{project.builder_total_projects || 1}</strong>
                        </span>
                      </div>
                      {project.about_builder && (
                        <p className="text-xs text-slate-600 leading-relaxed pt-1">
                          {project.about_builder}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 8. Explore Neighbourhood - Map View */}
              <ProjectNeighbourhoodMap
                projectName={project.name}
                locality={project.locality}
                lat={project.location_lat}
                lng={project.location_long}
              />
            </div>

            {/* Right 4 Columns Sticky Contact Seller */}
            <div className="lg:col-span-4 lg:sticky lg:top-36">
              <ProjectEnquiryForm
                projectId={project.id}
                projectName={project.name}
                builderName={project.builder_name}
                builderMobile={project.builder_mobile}
              />
            </div>
          </div>

          <EnquiryFormModal
            kind="project"
            projectId={project.id}
            projectName={project.name}
            builderName={project.builder_name}
            builderMobile={project.builder_mobile}
          />
        </div>
      </main>
      <Footer />
    </>
  );
}
