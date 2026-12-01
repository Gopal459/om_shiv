'use client';

import React, { useState } from 'react';
import { Maximize2 } from 'lucide-react';

interface FloorPlan {
  name: string;
  size?: string;
  unit?: string;
  price?: string;
  image?: string;
}

export const ProjectFloorPlansTabs: React.FC<{
  projectName: string;
  plans: FloorPlan[];
}> = ({ projectName, plans }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  if (!plans || plans.length === 0) return null;

  const current = plans[activeIdx] || plans[0];
  const formattedPrice = current.price
    ? Number(current.price) >= 10000000
      ? `₹ ${(Number(current.price) / 10000000).toFixed(2)} Cr`
      : Number(current.price) >= 100000
        ? `₹ ${(Number(current.price) / 100000).toFixed(2)} Lac`
        : `₹ ${Number(current.price).toLocaleString('en-IN')}`
    : 'Price on Request';

  return (
    <div id="floor-plan" className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5 shadow-sm scroll-mt-24">
      <h2 className="text-lg font-extrabold text-slate-900">
        {projectName} Price &amp; Floor Plan
      </h2>

      {/* BHK Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {plans.map((fp, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setActiveIdx(idx)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              activeIdx === idx
                ? 'bg-[#291BB0] text-white shadow-sm'
                : 'bg-[#F5F6FB] text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {fp.name}
          </button>
        ))}
      </div>

      {/* Active Plan Details */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F5F6FB] px-4 py-3 rounded-2xl">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Maximize2 className="w-4 h-4 text-[#291BB0]" />
            <span>
              {current.size ? `${current.size} ${current.unit || 'Sq.Ft'}` : 'Size on Request'}
            </span>
          </div>
          <div className="text-base font-extrabold text-[#F04B42]">{formattedPrice}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col items-center p-4">
          {current.image ? (
            <img
              src={current.image}
              alt={`${projectName} - ${current.name}`}
              className="max-h-72 w-auto object-contain rounded-xl"
            />
          ) : (
            <div className="py-12 text-xs text-slate-400">
              Floor plan preview available on request
            </div>
          )}
          <a
            href="#contact-seller"
            className="mt-4 px-5 py-2.5 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-xs font-extrabold shadow-sm"
          >
            Ask For Floor Plan
          </a>
        </div>
      </div>
    </div>
  );
};
