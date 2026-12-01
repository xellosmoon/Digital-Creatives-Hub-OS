import { useState, useEffect, useRef } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface GalleryImage {
  id: string;
  storage_path: string;
  image_url: string;
  title: string;
  category: string;
  badge: string;
}

const CARD_WIDTH_PX = 312;
const MARQUEE_PX_PER_SECOND = 30;

export default function HubGalleryMarquee(): JSX.Element {
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [selectedImage, setSelectedImage] = useState<GalleryImage | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetchImages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The marquee runs two always-on transform animations — real, ongoing
  // CPU/GPU cost that shouldn't be paid while the section is scrolled out
  // of view, or at all if the OS has asked for reduced motion.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsRunning(entry.isIntersecting),
      { threshold: 0.01 }
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  const fetchImages = async (): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('public_gallery')
        .select('*');

      if (error) throw error;

      // If no data from database, use mock data as fallback
      if (!data || data.length === 0) {
        setImages(getMockImages());
      } else {
        setImages(data as GalleryImage[]);
      }
    } catch (err) {
      // Fallback to mock data on error
      setImages(getMockImages());
    }
  };

  // Mock data fallback - using placeholder images that actually work
  const getMockImages = (): GalleryImage[] => [
    {
      id: '1',
      storage_path: 'morning-collaboration',
      image_url: 'https://images.pexels.com/photos/3184357/pexels-photo-3184357.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Morning Collaboration',
      category: 'Coworking',
      badge: '☕ Coworking Lounge',
    },
    {
      id: '2',
      storage_path: 'focus-session',
      image_url: 'https://images.pexels.com/photos/4974912/pexels-photo-4974912.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Focus Session',
      category: 'Productivity',
      badge: '💻 Deep Work Zone',
    },
    {
      id: '3',
      storage_path: 'team-brainstorm',
      image_url: 'https://images.pexels.com/photos/3182773/pexels-photo-3182773.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Team Brainstorm',
      category: 'Meetings',
      badge: '🎯 Meeting Room',
    },
    {
      id: '4',
      storage_path: 'podcast-recording',
      image_url: 'https://images.pexels.com/photos/3783471/pexels-photo-3783471.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Podcast Recording',
      category: 'Media',
      badge: '🎙️ Podcast Studio',
    },
    {
      id: '5',
      storage_path: 'design-sprint',
      image_url: 'https://images.pexels.com/photos/3182812/pexels-photo-3182812.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Design Sprint',
      category: 'Workshops',
      badge: '🎨 Design Sprint',
    },
    {
      id: '6',
      storage_path: 'community-hub',
      image_url: 'https://images.pexels.com/photos/1181406/pexels-photo-1181406.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Community Hub',
      category: 'Community',
      badge: '👥 Community Space',
    },
    {
      id: '7',
      storage_path: 'creative-session',
      image_url: 'https://images.pexels.com/photos/1839919/pexels-photo-1839919.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Creative Session',
      category: 'Studio',
      badge: '✨ Creative Studio',
    },
    {
      id: '8',
      storage_path: 'workshop-event',
      image_url: 'https://images.pexels.com/photos/1181533/pexels-photo-1181533.jpeg?auto=compress&cs=tinysrgb&w=800',
      title: 'Workshop Event',
      category: 'Events',
      badge: '🎪 Event Space',
    },
  ];

  // Duplicate images for seamless infinite scroll
  const row1Images = [...images, ...images];
  const row2Images = [...images.slice().reverse(), ...images.slice().reverse()];

  // Fixed speed, not fixed duration: one loop travels the width of every
  // photo, so a flat 30s loop got faster with each photo uploaded. Card is
  // w-72 + mx-3 = 312px; at 30px/s a 40-photo row takes ~7 minutes a loop.
  const loopSeconds = Math.max(40, Math.round((images.length * CARD_WIDTH_PX) / MARQUEE_PX_PER_SECOND));
  const rowStyle = (): React.CSSProperties => ({
    animationDuration: `${loopSeconds}s`,
    ...(isRunning ? {} : { animationPlayState: 'paused' }),
  });

  return (
    <section ref={sectionRef} className="py-12 md:py-16 bg-gradient-to-br from-slate-50 via-white to-amber-50 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 relative overflow-hidden">
      {/* Section Header */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10 text-center">
        <div className="flex justify-center mb-4">
          <span className="inline-flex items-center px-4 py-1.5 rounded-full text-sm font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            📸 Life at the Hub
          </span>
        </div>
        <h2 className="text-3xl md:text-4xl font-bold text-[#0C2340] dark:text-white mb-3">
          Where Iligan's Creatives Build & Connect
        </h2>
        <p className="text-lg text-gray-600 dark:text-gray-400 max-w-2xl mx-auto">
          A peek inside our coworking spaces, podcast rooms, and community workshops.
        </p>
      </div>

      {/* Marquee Container */}
      <div className="relative">
        {/* Left Edge Fade */}
        <div className="absolute left-0 top-0 bottom-0 w-32 bg-gradient-to-r from-slate-50 via-slate-50/80 to-transparent dark:from-slate-900 dark:via-slate-900/80 z-10 pointer-events-none" />

        {/* Right Edge Fade */}
        <div className="absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-amber-50 via-amber-50/80 to-transparent dark:from-amber-950/20 dark:via-amber-950/10 z-10 pointer-events-none" />

        {/* Row 1 - Scrolls Right */}
        <div className="flex overflow-hidden mb-6">
          <div
            className="flex animate-marquee-reverse hover:[animation-play-state:paused]"
            style={rowStyle()}
          >
            {row1Images.map((image, index) => (
              <ImageCard
                key={`${image.id}-${index}`}
                image={image}
                onClick={() => setSelectedImage(image)}
              />
            ))}
          </div>
        </div>

        {/* Row 2 - Scrolls Left */}
        <div className="flex overflow-hidden">
          <div
            className="flex animate-marquee hover:[animation-play-state:paused]"
            style={rowStyle()}
          >
            {row2Images.map((image, index) => (
              <ImageCard
                key={`${image.id}-${index}`}
                image={image}
                onClick={() => setSelectedImage(image)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {selectedImage && (
        <LightboxModal
          image={selectedImage}
          onClose={() => setSelectedImage(null)}
        />
      )}
    </section>
  );
}

function ImageCard({ image, onClick }: { image: GalleryImage; onClick: () => void }): JSX.Element {
  return (
    <div
      onClick={onClick}
      className="flex-shrink-0 w-72 mx-3 cursor-pointer group"
    >
      <div className="relative h-48 md:h-56 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-md overflow-hidden hover:scale-105 hover:shadow-xl transition-all duration-300">
        {/* Gallery Image */}
        <img
          src={image.image_url}
          alt={image.title}
          className="w-full h-full object-cover"
          loading="lazy"
          decoding="async"
        />

        {/* Overlay Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

        {/* Badge */}
        <div className="absolute bottom-3 left-3 right-3">
          <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm text-gray-800 dark:text-gray-100 shadow-sm">
            {image.badge}
          </span>
        </div>

        {/* Zoom Icon on Hover */}
        <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <div className="p-2 bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm rounded-full shadow-md">
            <ZoomIn className="w-4 h-4 text-gray-700 dark:text-gray-300" />
          </div>
        </div>
      </div>
    </div>
  );
}

function LightboxModal({ image, onClose }: { image: GalleryImage; onClose: () => void }): JSX.Element {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl w-full bg-white dark:bg-slate-800 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm rounded-full shadow-lg hover:bg-white dark:hover:bg-slate-700 transition-colors"
        >
          <X className="w-6 h-6 text-gray-700 dark:text-gray-300" />
        </button>

        {/* Image */}
        <img
          src={image.image_url}
          alt={image.title}
          className="w-full h-auto max-h-[70vh] object-cover"
          decoding="async"
        />

        {/* Caption */}
        <div className="p-6 bg-gradient-to-r from-slate-50 to-amber-50 dark:from-slate-900 dark:to-amber-950/20">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-2xl font-bold text-[#0C2340] dark:text-white mb-2">{image.title}</h3>
              <p className="text-gray-600 dark:text-gray-400">{image.category}</p>
            </div>
            <span className="inline-flex items-center px-4 py-2 rounded-full text-sm font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
              {image.badge}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
