import { Platform, PermissionsAndroid, NativeModules } from 'react-native';
import {
  launchImageLibrary,
  launchCamera,
  Asset,
} from 'react-native-image-picker';
import { apiClient } from '../api/client';
import { ADMIN_ENDPOINTS } from '../api/endpoints';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MIN_BYTES = 10 * 1024; // 10KB
const MAX_BYTES = 2 * 1024 * 1024; // 2MB

export interface UploadPhotosResult {
  uploadedUrls: string[];
  errors: string[];
  cancelled: boolean;
}

const uploadAssetsToEndpoint = async (
  assets: Asset[],
  endpoint: string,
): Promise<UploadPhotosResult> => {
  const validAssets: Asset[] = [];
  const errors: string[] = [];

  for (const asset of assets) {
    if (!asset.uri) continue;
    const name = asset.fileName || `photo_${Date.now()}.jpg`;
    const type = (asset.type || 'image/jpeg').toLowerCase();
    const size = asset.fileSize;

    if (!ALLOWED_TYPES.has(type)) {
      errors.push(`${name}: Only PNG, JPG, JPEG, or WEBP allowed.`);
      continue;
    }
    if (typeof size === 'number' && size < MIN_BYTES) {
      errors.push(`${name}: File is smaller than 10KB.`);
      continue;
    }
    if (typeof size === 'number' && size > MAX_BYTES) {
      errors.push(`${name}: File exceeds 2MB limit.`);
      continue;
    }
    validAssets.push(asset);
  }

  if (validAssets.length === 0) {
    return { uploadedUrls: [], errors, cancelled: false };
  }

  const results = await Promise.all(
    validAssets.map(async (asset, idx) => {
      const formData = new FormData();
      const fileName = asset.fileName || `property_${Date.now()}_${idx}.jpg`;
      const mimeType = asset.type || 'image/jpeg';

      formData.append('file', {
        uri: asset.uri,
        type: mimeType,
        name: fileName,
      } as any);

      try {
        const res = await apiClient.post(endpoint, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 45000,
        });
        const url = res.data?.url || res.data?.file_url || res.data?.path;
        if (url) {
          return { ok: true as const, url: String(url) };
        }
        return { ok: false as const, error: `${fileName}: Server returned no image URL.` };
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail || err?.message || `Upload failed for ${fileName}`;
        return { ok: false as const, error: String(detail) };
      }
    }),
  );

  const uploadedUrls: string[] = [];
  for (const r of results) {
    if (r.ok) uploadedUrls.push(r.url);
    else errors.push(r.error);
  }

  return { uploadedUrls, errors, cancelled: false };
};

export const pickAndUploadPropertyPhotos = async (
  source: 'library' | 'camera',
  remainingSlots: number,
  endpoint: string = ADMIN_ENDPOINTS.PROPERTIES.UPLOAD_IMAGE,
): Promise<UploadPhotosResult> => {
  if (remainingSlots <= 0) {
    return {
      uploadedUrls: [],
      errors: ['Maximum 10 photos reached. Remove a photo to upload more.'],
      cancelled: false,
    };
  }

  if (source === 'library' && Platform.OS === 'android' && NativeModules.PropiraMediaPicker?.pickImages) {
    try {
      const nativeRes = await NativeModules.PropiraMediaPicker.pickImages(
        Math.min(remainingSlots, 10),
      );
      if (nativeRes?.didCancel) {
        return { uploadedUrls: [], errors: [], cancelled: true };
      }
      const nativeAssets: Asset[] = Array.isArray(nativeRes?.assets) ? nativeRes.assets : [];
      if (nativeAssets.length === 0) {
        return { uploadedUrls: [], errors: [], cancelled: true };
      }
      return uploadAssetsToEndpoint(nativeAssets.slice(0, remainingSlots), endpoint);
    } catch (err: any) {
      return {
        uploadedUrls: [],
        errors: [err?.message || 'Could not open gallery.'],
        cancelled: false,
      };
    }
  }

  if (source === 'camera' && Platform.OS === 'android') {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
      {
        title: 'Camera Permission',
        message: 'Propira Admin needs camera access to capture property photos.',
        buttonPositive: 'Allow',
        buttonNegative: 'Cancel',
      },
    );
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      return {
        uploadedUrls: [],
        errors: ['Camera permission denied. Please allow camera access in Settings.'],
        cancelled: false,
      };
    }
  }

  const pickerResponse =
    source === 'camera'
      ? await launchCamera({
          mediaType: 'photo',
          quality: 0.8,
          maxWidth: 1600,
          maxHeight: 1600,
          saveToPhotos: false,
        })
      : await launchImageLibrary({
          mediaType: 'photo',
          selectionLimit: Math.min(remainingSlots, 10),
          quality: 0.8,
          maxWidth: 1600,
          maxHeight: 1600,
        });

  if (pickerResponse.didCancel) {
    return { uploadedUrls: [], errors: [], cancelled: true };
  }

  if (pickerResponse.errorCode) {
    return {
      uploadedUrls: [],
      errors: [pickerResponse.errorMessage || `Could not open ${source} (${pickerResponse.errorCode}).`],
      cancelled: false,
    };
  }

  const assets = pickerResponse.assets || [];
  if (assets.length === 0) {
    return { uploadedUrls: [], errors: [], cancelled: true };
  }

  return uploadAssetsToEndpoint(assets.slice(0, remainingSlots), endpoint);
};

export const pickAndUploadDocumentOrImage = async (
  endpoint: string,
): Promise<{ url: string | null; error: string | null; cancelled: boolean }> => {
  if (Platform.OS === 'android' && NativeModules.PropiraMediaPicker?.pickDocument) {
    try {
      const nativeRes = await NativeModules.PropiraMediaPicker.pickDocument();
      if (nativeRes?.didCancel) {
        return { url: null, error: null, cancelled: true };
      }
      const asset: Asset | undefined = Array.isArray(nativeRes?.assets)
        ? nativeRes.assets[0]
        : undefined;
      if (!asset?.uri) {
        return { url: null, error: null, cancelled: true };
      }
      const formData = new FormData();
      formData.append('file', {
        uri: asset.uri,
        type: asset.type || 'application/pdf',
        name: asset.fileName || `document_${Date.now()}.pdf`,
      } as any);

      const res = await apiClient.post(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      const url = res.data?.url || res.data?.file_url || res.data?.path;
      if (url) {
        return { url: String(url), error: null, cancelled: false };
      }
      return { url: null, error: 'Server returned no file URL.', cancelled: false };
    } catch (err: any) {
      const detail = err?.response?.data?.detail || err?.message || 'File upload failed.';
      return { url: null, error: String(detail), cancelled: false };
    }
  }

  // Fallback to image library picker if document module is not linked
  const fallback = await pickAndUploadPropertyPhotos('library', 1, endpoint);
  return {
    url: fallback.uploadedUrls[0] || null,
    error: fallback.errors[0] || null,
    cancelled: fallback.cancelled,
  };
};

