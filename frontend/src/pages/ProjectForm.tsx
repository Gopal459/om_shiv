import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, ImagePlus, Loader2, Save, Trash2, Upload } from 'lucide-react';

const NEARBY_FACILITIES = [
  'Bus Station',
  'Petrol Pump',
  'Bank',
  'Park',
  'School',
  'Shopping Mall',
  'Hospital',
  'ATM',
  'Fitness',
  'Grocery',
  'Pharmacy',
  'Movie Theater',
  'Restaurant',
];

interface FloorPlan {
  name: string;
  size: string;
  unit: string;
  price: string;
  image: string;
}

interface BuilderOption {
  id: number;
  employee_id: string;
  name: string;
  mobile: string;
}

export const ProjectForm: React.FC = () => {
  const { projectId } = useParams<{ projectId?: string }>();
  const isEdit = Boolean(projectId);
  const navigate = useNavigate();

  const [builders, setBuilders] = useState<BuilderOption[]>([]);
  const [segment, setSegment] = useState<number>(1);
  const [projectName, setProjectName] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [launchingDate, setLaunchingDate] = useState('');
  const [possessionDate, setPossessionDate] = useState('');
  const [possessionStatus, setPossessionStatus] = useState('Under Construction');
  const [aboutProject, setAboutProject] = useState('');

  const [builderId, setBuilderId] = useState<string>('');
  const [builderName, setBuilderName] = useState('');
  const [builderMobile, setBuilderMobile] = useState('');
  const [builderEstYear, setBuilderEstYear] = useState('');
  const [builderTotalProjects, setBuilderTotalProjects] = useState<number>(1);
  const [aboutBuilder, setAboutBuilder] = useState('');

  const [city, setCity] = useState('Alwar');
  const [location, setLocation] = useState('');
  const [sublocality, setSublocality] = useState('');
  const [lat, setLat] = useState('27.5530');
  const [lng, setLng] = useState('76.6346');
  const [category, setCategory] = useState('Residential');
  const [propertyType, setPropertyType] = useState('Apartment / Flat');
  const [subCategory, setSubCategory] = useState('Flat');

  const [priceFrom, setPriceFrom] = useState('3500000');
  const [priceTo, setPriceTo] = useState('6500000');
  const [totalArea, setTotalArea] = useState('');
  const [totalUnits, setTotalUnits] = useState<number>(50);
  const [minSize, setMinSize] = useState('');
  const [maxSize, setMaxSize] = useState('');
  const [noOfBhk, setNoOfBhk] = useState<number>(1);
  const [floorPlans, setFloorPlans] = useState<FloorPlan[]>([
    { name: '2 BHK Classic', size: '1150', unit: 'Sq.Ft', price: '3500000', image: '' },
  ]);

  const [flooring, setFlooring] = useState('Vitrified Tiles');
  const [fittings, setFittings] = useState('Branded Sanitary & CP');
  const [walls, setWalls] = useState('Acrylic Emulsion');
  const [furnishedType, setFurnishedType] = useState('Semi-Furnished');
  const [nearbyFacilities, setNearbyFacilities] = useState<string[]>(['Park', 'School', 'Hospital']);

  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [documentImage, setDocumentImage] = useState('');
  const [brochureImage, setBrochureImage] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    fetch('/v1/projects/builders', { headers })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (Array.isArray(rows)) setBuilders(rows);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!projectId) return;
    const token = localStorage.getItem('access_token');
    fetch(`/v1/projects/${projectId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load project');
        return r.json();
      })
      .then((p) => {
        setSegment(p.segment || 1);
        setProjectName(p.project_name || '');
        setReraNumber(p.rera_number || '');
        setLaunchingDate(p.launching_date || '');
        setPossessionDate(p.possession_date || '');
        setPossessionStatus(p.possession_status || 'Under Construction');
        setAboutProject(p.about_project || '');
        setBuilderId(p.builder_id ? String(p.builder_id) : '');
        setBuilderName(p.builder_name || '');
        setBuilderMobile(p.builder_mobile || '');
        setBuilderEstYear(p.builder_est_year || '');
        setBuilderTotalProjects(p.builder_total_projects || 0);
        setAboutBuilder(p.about_builder || '');
        setCity(p.city || 'Alwar');
        setLocation(p.location || '');
        setSublocality(p.sublocality || '');
        setLat(p.location_lat || '27.5530');
        setLng(p.location_long || '76.6346');
        setCategory(p.category || 'Residential');
        setPropertyType(p.property_type || 'Apartment / Flat');
        setSubCategory(p.sub_category || '');
        setPriceFrom(String(p.price_from || 0));
        setPriceTo(String(p.price_to || 0));
        setTotalArea(p.total_area || '');
        setTotalUnits(p.total_units || 0);
        setMinSize(p.min_size || '');
        setMaxSize(p.max_size || '');
        setNoOfBhk(p.no_of_bhk || 1);
        if (Array.isArray(p.flors_data) && p.flors_data.length > 0) setFloorPlans(p.flors_data);
        if (p.specifications) {
          setFlooring(p.specifications.flooring || '');
          setFittings(p.specifications.fittings || '');
          setWalls(p.specifications.walls || '');
          setFurnishedType(p.specifications.furnished_type || 'Semi-Furnished');
        }
        if (Array.isArray(p.nearby_facilities)) setNearbyFacilities(p.nearby_facilities);
        if (Array.isArray(p.reference_images)) setReferenceImages(p.reference_images);
        setDocumentImage(p.document_image || '');
        setBrochureImage(p.brochre_image || '');
      })
      .catch((err) => setError(err.message));
  }, [projectId]);

  const handleBhkCountChange = (count: number) => {
    const safe = Math.max(1, Math.min(10, count));
    setNoOfBhk(safe);
    setFloorPlans((prev) => {
      if (prev.length === safe) return prev;
      if (prev.length > safe) return prev.slice(0, safe);
      const extra: FloorPlan[] = Array.from({ length: safe - prev.length }, (_, idx) => ({
        name: `${prev.length + idx + 1} BHK Plan`,
        size: '',
        unit: 'Sq.Ft',
        price: '',
        image: '',
      }));
      return [...prev, ...extra];
    });
  };

  const uploadFile = async (file: File, kind: 'image' | 'brochure' | 'document'): Promise<string> => {
    const fd = new FormData();
    fd.append('file', file);
    const token = localStorage.getItem('access_token');
    const res = await fetch(`/v1/projects/upload-file?kind=${kind}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'File upload failed');
    return data.url;
  };

  const handleReferenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setUploading(true);
    setError('');
    try {
      const files = Array.from(e.target.files);
      const urls = await Promise.all(files.map((f) => uploadFile(f, 'image')));
      setReferenceImages((prev) => [...prev, ...urls]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!/^[0-9]{10}$/.test(builderMobile.trim())) {
      setError('Builder mobile must be an exact 10-digit number.');
      return;
    }
    if (referenceImages.length < 3) {
      setError('Please choose minimum 3 reference files !!');
      return;
    }
    if (floorPlans.filter((fp) => fp.name.trim()).length !== noOfBhk) {
      setError(`Floor plan names count must match No. of BHK (${noOfBhk}).`);
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('access_token');
      const url = isEdit ? `/v1/projects/${projectId}` : '/v1/projects';
      const method = isEdit ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          segment,
          project_name: projectName.trim(),
          rera_number: reraNumber.trim() || null,
          launching_date: launchingDate || null,
          possession_date: possessionDate || null,
          possession_status: possessionStatus,
          about_project: aboutProject.trim() || null,
          builder_id: builderId ? Number(builderId) : null,
          builder_name: builderName.trim(),
          builder_mobile: builderMobile.trim(),
          builder_est_year: builderEstYear.trim() || null,
          builder_total_projects: builderTotalProjects,
          about_builder: aboutBuilder.trim() || null,
          city: city.trim() || 'Alwar',
          location: location.trim(),
          sublocality: sublocality.trim() || null,
          location_lat: lat.trim() || null,
          location_long: lng.trim() || null,
          category,
          property_type: propertyType,
          sub_category: subCategory.trim() || null,
          price_from: parseFloat(priceFrom) || 0,
          price_to: parseFloat(priceTo) || 0,
          total_area: totalArea.trim() || null,
          total_units: totalUnits,
          min_size: minSize.trim() || null,
          max_size: maxSize.trim() || null,
          no_of_bhk: noOfBhk,
          flors_data: floorPlans,
          specifications: {
            flooring,
            fittings,
            walls,
            furnished_type: furnishedType,
          },
          nearby_facilities: nearbyFacilities,
          reference_images: referenceImages,
          document_image: documentImage || null,
          brochre_image: brochureImage || null,
          is_active: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to save project');
      navigate('/projects');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/projects')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Projects
        </button>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#E11D2E]" />
          {isEdit ? 'Edit Real Estate Project' : 'Add Real Estate Project'}
        </h1>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Segment & Basic Info */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            1. Segment &amp; Project Info
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Segment *</label>
              <select
                value={segment}
                onChange={(e) => setSegment(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value={1}>1 - Top Project</option>
                <option value={2}>2 - Trending Project</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Project Name * (Unique)</label>
              <input
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">RERA Number</label>
              <input
                type="text"
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
                placeholder="RAJ/P/2026/..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Launching Date</label>
              <input
                type="date"
                value={launchingDate}
                onChange={(e) => setLaunchingDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Possession Date</label>
              <input
                type="date"
                value={possessionDate}
                onChange={(e) => setPossessionDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Possession Status</label>
              <select
                value={possessionStatus}
                onChange={(e) => setPossessionStatus(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option>Ready to Move</option>
                <option>Under Construction</option>
                <option>New Launch</option>
              </select>
            </div>
          </div>
          <textarea
            rows={2}
            value={aboutProject}
            onChange={(e) => setAboutProject(e.target.value)}
            placeholder="About project..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
        </div>

        {/* 2. Builder Details */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            2. Builder Details &amp; Auto-Assignment
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Assigned Builder / Staff</label>
              <select
                value={builderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBuilderId(id);
                  const found = builders.find((b) => String(b.id) === id);
                  if (found) {
                    if (!builderName) setBuilderName(found.name);
                    if (!builderMobile && /^[0-9]{10}$/.test(found.mobile)) setBuilderMobile(found.mobile);
                  }
                }}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="">Select Builder / Staff</option>
                {builders.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.employee_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Builder Name *</label>
              <input
                type="text"
                required
                value={builderName}
                onChange={(e) => setBuilderName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Builder Mobile (10-digit) *</label>
              <input
                type="tel"
                required
                maxLength={10}
                value={builderMobile}
                onChange={(e) => setBuilderMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Year of Establishment</label>
              <input
                type="text"
                value={builderEstYear}
                onChange={(e) => setBuilderEstYear(e.target.value)}
                placeholder="e.g. 2012"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Total Projects</label>
              <input
                type="number"
                min={0}
                value={builderTotalProjects}
                onChange={(e) => setBuilderTotalProjects(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
          </div>
        </div>

        {/* 3. Category & Location */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            3. Category &amp; Location
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City *"
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location (e.g. Tijara Road) *"
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="text"
              value={sublocality}
              onChange={(e) => setSublocality(e.target.value)}
              placeholder="Sublocality"
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option>Residential</option>
              <option>Commercial</option>
              <option>Industrial</option>
              <option>Township</option>
            </select>
            <input
              type="text"
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              placeholder="Property Type"
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="text"
              value={subCategory}
              onChange={(e) => setSubCategory(e.target.value)}
              placeholder="Subcategory"
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        {/* 4. Price, Area & Dynamic Floor Plans */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            4. Price, Area &amp; Dynamic Floor Plans
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Price From (₹)</label>
              <input
                type="number"
                value={priceFrom}
                onChange={(e) => setPriceFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Price To (₹)</label>
              <input
                type="number"
                value={priceTo}
                onChange={(e) => setPriceTo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Total Units</label>
              <input
                type="number"
                value={totalUnits}
                onChange={(e) => setTotalUnits(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">No. of BHK Plans *</label>
              <input
                type="number"
                min={1}
                max={10}
                value={noOfBhk}
                onChange={(e) => handleBhkCountChange(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              />
            </div>
          </div>

          <div className="space-y-2">
            {floorPlans.map((fp, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50">
                <input
                  type="text"
                  required
                  value={fp.name}
                  onChange={(e) =>
                    setFloorPlans((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                    )
                  }
                  placeholder={`Plan ${idx + 1} Name *`}
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={fp.size}
                  onChange={(e) =>
                    setFloorPlans((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, size: e.target.value } : row))
                    )
                  }
                  placeholder="Size (e.g. 1250)"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={fp.unit}
                  onChange={(e) =>
                    setFloorPlans((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                    )
                  }
                  placeholder="Unit (Sq.Ft)"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={fp.price}
                  onChange={(e) =>
                    setFloorPlans((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, price: e.target.value } : row))
                    )
                  }
                  placeholder="Price (₹)"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
                <label className="px-2.5 py-2 rounded-lg border border-dashed border-indigo-400 text-[11px] font-bold text-indigo-600 flex items-center justify-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  {fp.image ? 'Plan Uploaded ✓' : 'Plan Image'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const url = await uploadFile(f, 'image');
                        setFloorPlans((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, image: url } : row))
                        );
                      } catch (err: any) {
                        setError(err.message);
                      }
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Specifications & 13 Nearby Facilities */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            5. Specifications &amp; 13 Nearby Facilities
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={flooring}
              onChange={(e) => setFlooring(e.target.value)}
              placeholder="Flooring"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="text"
              value={fittings}
              onChange={(e) => setFittings(e.target.value)}
              placeholder="Fittings"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="text"
              value={walls}
              onChange={(e) => setWalls(e.target.value)}
              placeholder="Walls"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <select
              value={furnishedType}
              onChange={(e) => setFurnishedType(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option>Unfurnished</option>
              <option>Semi-Furnished</option>
              <option>Fully Furnished</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {NEARBY_FACILITIES.map((fac) => {
              const active = nearbyFacilities.includes(fac);
              return (
                <button
                  key={fac}
                  type="button"
                  onClick={() =>
                    setNearbyFacilities((prev) =>
                      prev.includes(fac) ? prev.filter((x) => x !== fac) : [...prev, fac]
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer flex items-center gap-1 ${
                    active
                      ? 'bg-[#CE0000] text-white border-[#CE0000]'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {active && <CheckCircle2 className="w-3 h-3" />}
                  {fac}
                </button>
              );
            })}
          </div>
        </div>

        {/* 6. Reference Images (Min 3), Document & Brochure */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600">
            6. Reference Photos (Min 3) &amp; Brochure
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              {uploading ? 'Uploading...' : `Upload Reference Images (${referenceImages.length}/min 3)`}
              <input
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={handleReferenceUpload}
              />
            </label>

            <label className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {brochureImage ? 'Brochure Uploaded ✓' : 'Upload Brochure (PDF/Image)'}
              <input
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setBrochureImage(await uploadFile(f, 'brochure'));
                  } catch (err: any) {
                    setError(err.message);
                  }
                }}
              />
            </label>
          </div>

          {referenceImages.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
              {referenceImages.map((img, i) => (
                <div key={i} className="relative rounded-xl overflow-hidden border border-slate-200 aspect-video">
                  <img src={img} alt={`Ref ${i + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setReferenceImages((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute top-1 right-1 p-1 rounded-full bg-rose-600 text-white cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-extrabold shadow-md inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {isEdit ? 'Update Project' : 'Save Project'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ProjectForm;
