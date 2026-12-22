import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from 'react';
import { Camera, CheckCircle2, Trash2, UploadCloud } from 'lucide-react';
import {
  EventMeta,
  PublicPassRecord,
  validateRegistrationInput,
} from '../shared/registration';
import { isJsonResponse } from '../utils/firebaseErrors';
import { FoodPassCard } from './FoodPassCard';

interface RegistrationFormProps {
  meta: EventMeta;
  onSuccess: (pass: PublicPassRecord, passToken: string, smtpSent: boolean) => void;
}

/**
 * Resize large camera photos cleanly in the browser to <= 900px and <= ~1 MB JPEG
 * so uploads stay fast and crisp on both mobile and desktop.
 */
async function readAndResizeImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP photo.');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 350 * 1024) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected image.'));
    el.src = rawDataUrl;
  });

  const maxSide = 900;
  let { width, height } = img;
  if (width > maxSide || height > maxSide) {
    const ratio = Math.min(maxSide / width, maxSide / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function RegistrationForm({ meta, onSuccess }: RegistrationFormProps) {
  const [parentName, setParentName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [dishNote, setDishNote] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoFileName, setPhotoFileName] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePhotoFile = async (file: File | null | undefined) => {
    if (!file) return;
    setSubmitError(null);
    try {
      const processed = await readAndResizeImage(file);
      setPhotoDataUrl(processed);
      setPhotoFileName(file.name);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.photoDataUrl;
        return next;
      });
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        photoDataUrl: err instanceof Error ? err.message : 'Invalid photo file.',
      }));
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handlePhotoFile(e.target.files?.[0]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handlePhotoFile(e.dataTransfer.files?.[0]);
  };

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const payload = {
      parentName,
      studentName,
      phoneNumber,
      address,
      email,
      photoDataUrl,
      dishNote,
    };

    const validation = validateRegistrationInput(payload);
    if (!validation.ok) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!isJsonResponse(res.headers.get('content-type'))) {
        setSubmitError(
          'The registration backend is not reachable at this URL. If hosted on GitHub Pages, please deploy this app with its Node.js server running.',
        );
        return;
      }
      const data = (await res.json()) as {
        pass?: PublicPassRecord;
        passToken?: string;
        smtpSent?: boolean;
        error?: string;
        errors?: Record<string, string>;
      };

      if (!res.ok || !data.pass || !data.passToken) {
        if (data.errors) setErrors(data.errors);
        setSubmitError(data.error || 'Could not complete registration. Please check your details.');
        return;
      }

      onSuccess(data.pass, data.passToken, Boolean(data.smtpSent));
    } catch {
      setSubmitError('Network error while saving your registration. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputBase =
    'w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#241911] placeholder:text-[#9A8879] transition-colors focus:outline-none focus:ring-2 focus:ring-[#D97706]/40';

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold text-[#7A1F2B]">
          No Account or Password Needed
        </p>
        <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#241911]">
          Parents Food Competition Registration
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-[#665345] leading-relaxed">
          Enter your details below and watch your personal food competition pass update live. Only you can view or download your pass after registering.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Registration Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-6 rounded-2xl bg-white border border-[#E6DAC4] p-6 sm:p-7 space-y-5"
        >
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <div>
            <label htmlFor="parent-name" className="block text-sm font-semibold text-[#241911] mb-1.5">
              Parent&apos;s Name <span className="text-[#7A1F2B]">*</span>
            </label>
            <input
              id="parent-name"
              name="parentName"
              type="text"
              autoComplete="name"
              placeholder="e.g. Lakshmi Narayana"
              value={parentName}
              onChange={(e) => {
                setParentName(e.target.value);
                clearError('parentName');
              }}
              aria-invalid={Boolean(errors.parentName)}
              className={`${inputBase} ${errors.parentName ? 'border-[#DC2626]' : 'border-[#D9CEB8]'}`}
            />
            {errors.parentName && (
              <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.parentName}</p>
            )}
          </div>

          <div>
            <label htmlFor="student-name" className="block text-sm font-semibold text-[#241911] mb-1.5">
              Student&apos;s Name <span className="text-[#7A1F2B]">*</span>
            </label>
            <input
              id="student-name"
              name="studentName"
              type="text"
              placeholder="e.g. Sai Karthik"
              value={studentName}
              onChange={(e) => {
                setStudentName(e.target.value);
                clearError('studentName');
              }}
              aria-invalid={Boolean(errors.studentName)}
              className={`${inputBase} ${errors.studentName ? 'border-[#DC2626]' : 'border-[#D9CEB8]'}`}
            />
            {errors.studentName && (
              <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.studentName}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="phone-number" className="block text-sm font-semibold text-[#241911] mb-1.5">
                Phone Number <span className="text-[#7A1F2B]">*</span>
              </label>
              <input
                id="phone-number"
                name="phoneNumber"
                type="tel"
                autoComplete="tel"
                placeholder="e.g. 98765 43210"
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(e.target.value);
                  clearError('phoneNumber');
                }}
                aria-invalid={Boolean(errors.phoneNumber)}
                className={`${inputBase} tabular-nums ${errors.phoneNumber ? 'border-[#DC2626]' : 'border-[#D9CEB8]'}`}
              />
              {errors.phoneNumber && (
                <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.phoneNumber}</p>
              )}
            </div>

            <div>
              <label htmlFor="email-address" className="block text-sm font-semibold text-[#241911] mb-1.5">
                Email Address <span className="text-[#7A1F2B]">*</span>
              </label>
              <input
                id="email-address"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="parent@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearError('email');
                }}
                aria-invalid={Boolean(errors.email)}
                className={`${inputBase} ${errors.email ? 'border-[#DC2626]' : 'border-[#D9CEB8]'}`}
              />
              {errors.email && (
                <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.email}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="address" className="block text-sm font-semibold text-[#241911] mb-1.5">
              Address <span className="text-[#7A1F2B]">*</span>
            </label>
            <textarea
              id="address"
              name="address"
              rows={2}
              autoComplete="street-address"
              placeholder="House/Street, Locality, City, PIN code"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                clearError('address');
              }}
              aria-invalid={Boolean(errors.address)}
              className={`${inputBase} resize-none ${errors.address ? 'border-[#DC2626]' : 'border-[#D9CEB8]'}`}
            />
            {errors.address && (
              <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.address}</p>
            )}
          </div>

          <div>
            <label htmlFor="dish-note" className="block text-sm font-semibold text-[#241911] mb-1.5">
              Signature Dish <span className="font-normal text-[#665345]">(optional)</span>
            </label>
            <input
              id="dish-note"
              name="dishNote"
              type="text"
              placeholder="e.g. Ragi Halwa, Sweet Pongal, Pulihora"
              value={dishNote}
              onChange={(e) => {
                setDishNote(e.target.value);
                clearError('dishNote');
              }}
              className={`${inputBase} border-[#D9CEB8]`}
            />
          </div>

          {/* Pass Photo Upload */}
          <div>
            <label htmlFor="pass-photo" className="block text-sm font-semibold text-[#241911] mb-1.5">
              Pass Photo <span className="text-[#7A1F2B]">*</span>
            </label>

            <input
              ref={fileInputRef}
              id="pass-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onFileChange}
              className="sr-only"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
                isDragging
                  ? 'border-[#D97706] bg-[#FEF3C7]/45'
                  : errors.photoDataUrl
                    ? 'border-[#DC2626] bg-[#FEF2F2]/50'
                    : 'border-[#D9CEB8] bg-[#FFFCF7]'
              }`}
            >
              {photoDataUrl ? (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={photoDataUrl}
                      alt="Uploaded pass photo preview"
                      className="w-14 h-16 rounded-lg object-cover border border-[#C6963D] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F6B4A] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Photo ready
                      </p>
                      <p className="text-xs text-[#665345] truncate max-w-[200px] mt-0.5">
                        {photoFileName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-xs font-medium text-[#241911] cursor-pointer"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      aria-label="Remove uploaded photo"
                      onClick={() => {
                        setPhotoDataUrl('');
                        setPhotoFileName('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="p-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#FEF2F2] text-[#665345] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#FDF5E6] border border-[#E6DAC4] flex items-center justify-center text-[#B45309] shrink-0">
                      <UploadCloud className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[#241911]">
                        Upload a clear portrait photo
                      </p>
                      <p className="text-xs text-[#665345] mt-0.5">
                        JPG, PNG, or WebP · Max 2 MB
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#C6963D] bg-white hover:bg-[#FDF5E6] text-xs font-semibold text-[#7A1F2B] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Choose Photo
                  </button>
                </div>
              )}
            </div>
            {errors.photoDataUrl && (
              <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{errors.photoDataUrl}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 px-6 rounded-lg bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {isSubmitting ? 'Creating Your Pass...' : 'Generate My Food Competition Pass'}
          </button>

          <p className="text-xs text-[#665345] text-center leading-relaxed">
            Your personal details stay private and are shared only with the Sri Satya Sai Anandam Hostel event organizers.
          </p>
        </form>

        {/* Live Pass Card Preview */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#7A1F2B]">
              Live Pass Preview
            </h2>
            <span className="text-xs text-[#665345]">
              Updates as you type
            </span>
          </div>
          <FoodPassCard
            isPreview
            compact
            logoUrl={meta.logoUrl}
            venueLabel={meta.venueLabel}
            data={{
              passId: 'SSSAH-2026-•••',
              parentName,
              studentName,
              phoneNumber,
              address,
              email,
              dishNote,
              photoUrl: photoDataUrl || null,
            }}
          />
          <p className="text-xs text-[#665345] leading-relaxed">
            Once submitted, you&apos;ll receive your official Pass ID, a private downloadable PNG image, and a secure link so you can reopen your pass anytime.
          </p>
        </div>
      </div>
    </section>
  );
}
