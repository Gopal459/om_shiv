import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Building2,
  CheckCircle2,
  FileDown,
  Layers,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { ProjectEnquiryForm } from '@/components/ProjectEnquiryForm';
import { fetchPublicProjectBySlug } from '@/lib/api';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await fetchPublicProjectBySlug(slug);
  if (!project) return { title: 'Project Not Found | AlwarMap.com' };
  return {
    title: `${project.name} in ${project.locality} | AlwarMap.com`,
    description: project.description,
  };
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = await fetchPublicProjectBySlug(slug);
  if (!project) notFound();

  const images = project.reference_images?.length ? project.reference_images : [project.imageUrl];

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <nav className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <Link href="/" className="hover:text-[#291BB0]">Home</Link>
            <span>/</span>
            <Link href="/projects" className="hover:text-[#291BB0]">Projects</Link>
            <span>/</span>
            <span className="text-slate-900">{project.name}</span>
          </nav>

          {/* Hero Gallery & Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2">
                  <img
                    src={images[0]}
                    alt={project.name}
                    className="sm:col-span-2 w-full h-72 object-cover rounded-2xl"
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-1 gap-2">
                    <img
                      src={images[1] || images[0]}
                      alt={`${project.name} view 2`}
                      className="w-full h-35 object-cover rounded-2xl"
                    />
                    <img
                      src={images[2] || images[0]}
                      alt={`${project.name} view 3`}
                      className="w-full h-35 object-cover rounded-2xl"
                    />
                  </div>
                </div>

                <div className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="px-3 py-1 rounded-full bg-[#291BB0] text-white text-xs font-bold">
                        {project.badge}
                      </span>
                      {project.rera_number && (
                        <span className="ml-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                          RERA: {project.rera_number}
                        </span>
                      )}
                      <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {project.name}
                      </h1>
                      <p className="mt-1 text-sm text-slate-500 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#F04B42]" />
                        {project.locality}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-xs font-bold text-slate-400 uppercase">Price Range</div>
                      <div className="text-xl font-extrabold text-[#F04B42]">{project.startingPrice}</div>
                      <div className="text-xs font-semibold text-emerald-700 mt-0.5">{project.statusText}</div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{project.description}</p>

                  {project.brochre_image && (
                    <a
                      href={project.brochre_image}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#291BB0]/10 text-[#291BB0] text-xs font-extrabold hover:bg-[#291BB0]/15"
                    >
                      <FileDown className="w-4 h-4" />
                      Download Project Brochure
                    </a>
                  )}
                </div>
              </div>

              {/* Dynamic Floor Plans */}
              {project.flors_data && project.flors_data.length > 0 && (
                <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-sm">
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Layers className="w-5 h-5 text-[#291BB0]" />
                    Floor Plans ({project.flors_data.length})
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {project.flors_data.map((fp, idx) => (
                      <div key={idx} className="rounded-2xl border border-slate-200 p-4 bg-[#F5F6FB]/50 space-y-2">
                        {fp.image && (
                          <img
                            src={fp.image}
                            alt={fp.name}
                            className="w-full h-36 object-cover rounded-xl border border-slate-200"
                          />
                        )}
                        <div className="font-extrabold text-slate-900">{fp.name}</div>
                        <div className="text-xs text-slate-600 flex justify-between">
                          <span>Size: {fp.size || '—'} {fp.unit || ''}</span>
                          <span className="font-bold text-[#F04B42]">{fp.price ? `₹ ${Number(fp.price).toLocaleString('en-IN')}` : 'On Request'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Nearby Facilities & Builder Info */}
              {project.nearby_facilities && project.nearby_facilities.length > 0 && (
                <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3 shadow-sm">
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    Nearby Facilities
                  </h2>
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

              {project.builder_name && (
                <div className="bg-white rounded-3xl border border-slate-200 p-6 flex items-center gap-4 shadow-sm">
                  <div className="w-12 h-12 rounded-2xl bg-[#291BB0]/10 text-[#291BB0] flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-400 uppercase">Developed By</div>
                    <div className="text-base font-extrabold text-slate-900">{project.builder_name}</div>
                    <div className="text-xs text-slate-500">
                      {project.builder_est_year ? `Est. ${project.builder_est_year} • ` : ''}
                      {project.builder_total_projects ? `${project.builder_total_projects} Projects Delivered` : 'Verified Builder'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Sticky Enquiry Form */}
            <div className="lg:col-span-4 lg:sticky lg:top-24">
              <ProjectEnquiryForm projectId={project.id} projectName={project.name} />
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
