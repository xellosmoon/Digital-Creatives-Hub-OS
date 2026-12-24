import { useState, useEffect, useRef } from 'react';
import BrandedLoader from '../components/shared/BrandedLoader';
import { Plus, RefreshCw, ArrowLeft, Trash2, Edit2, Image as ImageIcon, Upload, X, Check, Eye, EyeOff, Smile } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';

// Curated set for the badge picker below — covers the categories this
// gallery actually uses, so the admin doesn't need to know how to type an
// emoji or hunt through a full system picker for one.
const BADGE_EMOJIS: { emoji: string; label: string }[] = [
  { emoji: '☕', label: 'Coworking' },
  { emoji: '💻', label: 'Deep work' },
  { emoji: '🎯', label: 'Meeting' },
  { emoji: '🎙️', label: 'Podcast' },
  { emoji: '🎨', label: 'Design' },
  { emoji: '👥', label: 'Community' },
  { emoji: '✨', label: 'Creative' },
  { emoji: '🎪', label: 'Event' },
  { emoji: '📸', label: 'Photo' },
  { emoji: '🎉', label: 'Celebration' },
  { emoji: '💡', label: 'Idea' },
  { emoji: '🚀', label: 'Launch' },
  { emoji: '📚', label: 'Workshop' },
  { emoji: '🖥️', label: 'Tech' },
  { emoji: '🎧', label: 'Audio' },
  { emoji: '🏆', label: 'Award' },
  { emoji: '🤝', label: 'Collaboration' },
  { emoji: '🌟', label: 'Featured' },
];

// Downscale + re-encode as JPEG before upload — the marquee on the homepage
// renders many of these at once while continuously animating, so an
// unoptimized multi-MB phone photo (or a dozen of them) is what was making
// the page heavy on slower machines. 1600px is comfortably larger than the
// biggest size it's ever displayed at (a ~288px-wide card, even at 3x DPI).
async function compressImage(file: File, maxDimension = 1600, quality = 0.82): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return file;

    return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

interface GalleryImage {
  id: string;
  title: string;
  category: string;
  badge: string;
  storage_path: string;
  image_url: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface FormData {
  title: string;
  category: string;
  badge: string;
  storage_path: string;
  image_url: string;
  display_order: number;
}

/**
 * Admin page for managing homepage gallery images (CRUD).
 * Accessible at /admin/gallery — protected by the ProtectedRoute wrapper.
 */
export default function GalleryManagement(): JSX.Element {
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingImage, setEditingImage] = useState<GalleryImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const badgeInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState<FormData>({
    title: '',
    category: '',
    badge: '',
    storage_path: '',
    image_url: '',
    display_order: 0,
  });

  useEffect(() => {
    fetchImages();
  }, []);

  const fetchImages = async (): Promise<void> => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('hub_gallery')
        .select('*')
        .order('display_order', { ascending: true });
      
      if (error) throw error;
      setImages((data as GalleryImage[]) ?? []);
    } catch (err) {
      console.error('Error fetching gallery images:', err);
      toast.error('Failed to load gallery images');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = (): void => {
    setEditingImage(null);
    setFormData({
      title: '',
      category: '',
      badge: '',
      storage_path: '',
      image_url: '',
      display_order: images.length,
    });
    setShowModal(true);
  };

  const handleEdit = (image: GalleryImage): void => {
    setEditingImage(image);
    setFormData({
      title: image.title,
      category: image.category,
      badge: image.badge,
      storage_path: image.storage_path,
      image_url: image.image_url,
      display_order: image.display_order,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string, storagePath: string): Promise<void> => {
    if (!confirm('Are you sure you want to delete this image?')) return;

    try {
      const { error } = await supabase
        .from('hub_gallery')
        .delete()
        .eq('id', id);

      if (error) throw error;

      if (storagePath) {
        await supabase.storage.from('gallery').remove([storagePath]);
      }

      toast.success('Image deleted successfully');
      fetchImages();
    } catch (err) {
      console.error('Error deleting image:', err);
      toast.error('Failed to delete image');
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean): Promise<void> => {
    try {
      const { error } = await supabase
        .from('hub_gallery')
        .update({ is_active: !currentStatus })
        .eq('id', id);

      if (error) throw error;
      toast.success(`Image ${!currentStatus ? 'activated' : 'deactivated'}`);
      fetchImages();
    } catch (err) {
      console.error('Error toggling image status:', err);
      toast.error('Failed to update image status');
    }
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setUploading(true);

    try {
      if (!formData.image_url) {
        toast.error('Please upload an image first');
        setUploading(false);
        return;
      }

      if (editingImage) {
        // Update existing
        const { error } = await supabase
          .from('hub_gallery')
          .update({
            title: formData.title,
            category: formData.category,
            badge: formData.badge,
            storage_path: formData.storage_path,
            image_url: formData.image_url,
            display_order: formData.display_order,
          })
          .eq('id', editingImage.id);

        if (error) throw error;
        toast.success('Image updated successfully');
      } else {
        // Create new
        const { error } = await supabase
          .from('hub_gallery')
          .insert({
            title: formData.title,
            category: formData.category,
            badge: formData.badge,
            storage_path: formData.storage_path,
            image_url: formData.image_url,
            display_order: formData.display_order,
            is_active: true,
          });

        if (error) throw error;
        toast.success('Image added successfully');
      }

      setShowModal(false);
      fetchImages();
    } catch (err) {
      console.error('Error saving image:', err);
      toast.error('Failed to save image');
    } finally {
      setUploading(false);
    }
  };

  const handleImageUpload = async (file: File): Promise<void> => {
    setUploading(true);
    try {
      const compressed = await compressImage(file).catch(() => file);
      const path = `gallery_${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('gallery')
        .upload(path, compressed, { contentType: 'image/jpeg' });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('gallery').getPublicUrl(path);

      setFormData(prev => ({
        ...prev,
        storage_path: path,
        image_url: data.publicUrl,
      }));

      toast.success('Image uploaded');
    } catch (err) {
      console.error('Error uploading image:', err);
      toast.error('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  // Inserts at the cursor position (like any emoji picker) rather than
  // just appending, so it works whether the admin already typed the label
  // first or hasn't typed anything yet.
  const handlePickEmoji = (emoji: string): void => {
    const input = badgeInputRef.current;
    const start = input?.selectionStart ?? formData.badge.length;
    const end = input?.selectionEnd ?? formData.badge.length;
    const next = formData.badge.slice(0, start) + emoji + formData.badge.slice(end);

    setFormData(prev => ({ ...prev, badge: next }));
    setShowEmojiPicker(false);

    requestAnimationFrame(() => {
      input?.focus();
      const cursor = start + emoji.length;
      input?.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <Link
              to="/admin"
              className="p-2 rounded-lg bg-white border border-line hover:bg-gray-50 transition-colors dark:bg-tint dark:hover:bg-slate-700"
            >
              <ArrowLeft className="w-5 h-5 text-mute" />
            </Link>
            <div>
              <h1 className="text-3xl font-semibold text-ink">Gallery Management</h1>
              <p className="text-mute mt-1">Manage homepage gallery images</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={fetchImages}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-line hover:bg-gray-50 transition-colors dark:bg-tint dark:hover:bg-slate-700 dark:text-gray-300"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
            <button
              onClick={handleCreate}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-800 text-white hover:bg-brand-800/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Image
            </button>
          </div>
        </div>

        {/* Images Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <BrandedLoader />
          </div>
        ) : images.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-line dark:bg-tint">
            <ImageIcon className="w-16 h-16 text-gray-300 mx-auto mb-4 dark:text-gray-600" />
            <h3 className="text-lg font-semibold text-gray-700 mb-2 dark:text-gray-200">No images yet</h3>
            <p className="text-mute mb-4">Add your first gallery image to get started</p>
            <button
              onClick={handleCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-800 text-white hover:bg-brand-800/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add First Image
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {images.map((image) => (
              <div
                key={image.id}
                className={`bg-white rounded-2xl border-2 overflow-hidden transition-all dark:bg-tint ${
                  image.is_active ? 'border-line shadow-md' : 'border-line opacity-60'
                }`}
              >
                <div className="aspect-video bg-gray-100 relative dark:bg-canvas">
                  <img
                    src={image.image_url}
                    alt={image.title}
                    className="w-full h-full object-cover"
                  />
                  {!image.is_active && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <span className="text-white font-semibold">Inactive</span>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="font-semibold text-ink mb-1 truncate">{image.title}</h3>
                  <p className="text-sm text-mute mb-2">{image.category}</p>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded-full dark:bg-amber-900/30 dark:text-amber-300">
                      {image.badge}
                    </span>
                    <span className="text-xs text-mute">Order: {image.display_order}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEdit(image)}
                      className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors text-sm dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-gray-200"
                    >
                      <Edit2 className="w-4 h-4" />
                      Edit
                    </button>
                    <button
                      onClick={() => handleToggleActive(image.id, image.is_active)}
                      className={`flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg transition-colors text-sm ${
                        image.is_active
                          ? 'bg-amber-100 hover:bg-amber-200 text-amber-700 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 dark:text-amber-300'
                          : 'bg-green-100 hover:bg-green-200 text-green-700 dark:bg-green-900/30 dark:hover:bg-green-900/50 dark:text-green-300'
                      }`}
                    >
                      {image.is_active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      {image.is_active ? 'Hide' : 'Show'}
                    </button>
                    <button
                      onClick={() => handleDelete(image.id, image.storage_path)}
                      className="flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors text-sm dark:bg-red-900/30 dark:hover:bg-red-900/50 dark:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto dark:bg-tint">
            <div className="p-6 border-b border-line">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-ink">
                  {editingImage ? 'Edit Image' : 'Add New Image'}
                </h2>
                <button
                  onClick={() => setShowModal(false)}
                  className="p-2 rounded-lg hover:bg-gray-100 transition-colors dark:hover:bg-slate-700"
                >
                  <X className="w-5 h-5 text-mute" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-mute mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-4 py-2 rounded-lg border border-line focus:ring-2 focus:ring-brand-800 focus:border-transparent dark:bg-canvas dark:text-white dark:placeholder-slate-400"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-mute mb-1">
                  Category *
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-4 py-2 rounded-lg border border-line focus:ring-2 focus:ring-brand-800 focus:border-transparent dark:bg-canvas dark:text-white"
                  required
                >
                  <option value="">Select category...</option>
                  <option value="Coworking">Coworking</option>
                  <option value="Productivity">Productivity</option>
                  <option value="Meetings">Meetings</option>
                  <option value="Media">Media</option>
                  <option value="Workshops">Workshops</option>
                  <option value="Community">Community</option>
                  <option value="Studio">Studio</option>
                  <option value="Events">Events</option>
                </select>
              </div>

              <div className="relative">
                <label className="block text-sm font-semibold text-mute mb-1">
                  Badge Text (with emoji) *
                </label>
                <div className="flex gap-2">
                  <input
                    ref={badgeInputRef}
                    type="text"
                    value={formData.badge}
                    onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                    placeholder="e.g., ☕ Coworking Lounge"
                    className="flex-1 px-4 py-2 rounded-lg border border-line focus:ring-2 focus:ring-brand-800 focus:border-transparent dark:bg-canvas dark:text-white dark:placeholder-slate-400"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(prev => !prev)}
                    title="Insert an emoji"
                    className={`px-3 rounded-lg border transition-colors ${
                      showEmojiPicker
                        ? 'border-brand-800 bg-brand-800/5 dark:bg-slate-700'
                        : 'border-line hover:bg-gray-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Smile className="w-5 h-5 text-mute" />
                  </button>
                </div>
                <p className="text-xs text-mute mt-1">Not sure how to type an emoji? Click the smiley to pick one.</p>

                {showEmojiPicker && (
                  <div className="absolute z-10 mt-1 right-0 w-64 p-3 bg-white dark:bg-tint border border-line rounded-xl shadow-lg grid grid-cols-6 gap-1">
                    {BADGE_EMOJIS.map(({ emoji, label }) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handlePickEmoji(emoji)}
                        title={label}
                        className="text-xl p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-mute mb-1">
                  Display Order *
                </label>
                <input
                  type="number"
                  value={formData.display_order}
                  onChange={(e) => setFormData({ ...formData, display_order: parseInt(e.target.value) || 0 })}
                  className="w-full px-4 py-2 rounded-lg border border-line focus:ring-2 focus:ring-brand-800 focus:border-transparent dark:bg-canvas dark:text-white"
                  required
                />
                <p className="text-xs text-mute mt-1">Lower numbers appear first</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-mute mb-1">
                  Image *
                </label>
                <div className="border-2 border-dashed border-line rounded-lg p-6 text-center hover:border-brand-800 transition-colors dark:hover:border-primary-400">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file);
                    }}
                    className="hidden"
                    id="image-upload"
                  />
                  <label
                    htmlFor="image-upload"
                    className="cursor-pointer flex flex-col items-center"
                  >
                    <Upload className="w-8 h-8 text-mute mb-2" />
                    <span className="text-sm text-mute">
                      {uploading ? 'Uploading...' : formData.image_url ? 'Click to replace image' : 'Click to upload image'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Preview */}
              {formData.image_url && (
                <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden dark:bg-canvas">
                  <img
                    src={formData.image_url}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2 rounded-lg border border-line hover:bg-gray-50 transition-colors dark:hover:bg-slate-700 dark:text-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="flex-1 px-4 py-2 rounded-lg bg-brand-800 text-white hover:bg-brand-800/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {uploading ? (
                    <span className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Saving...
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2">
                      <Check className="w-4 h-4" />
                      {editingImage ? 'Update' : 'Add'} Image
                    </span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
