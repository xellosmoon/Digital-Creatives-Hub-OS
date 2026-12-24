import { useState, useEffect } from 'react';
import { Building2, MapPin, Calendar, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';
import PageHeader from '../components/shared/PageHeader';
import BrandedLoader from '../components/shared/BrandedLoader';
import { Helmet } from 'react-helmet-async';

interface Designation {
  position: string;
  department?: string;
}

interface TeamMember {
  id: string;
  name: string;
  designations: Designation[];
  bio: string | null;
  image_url: string | null;
  is_featured: boolean;
  sort_order: number;
  created_at: string;
  phone: string | null;
  email: string | null;
}

export default function AboutUs(): JSX.Element {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTeam();
  }, []);

  const fetchTeam = async (): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('hub_team')
        .select('*')
        .order('is_featured', { ascending: false })
        .order('sort_order', { ascending: true });

      if (error) throw error;
      setTeam(data || []);
    } catch (err) {
      console.error('Error fetching team:', err);
      toast.error('Failed to load team members');
    } finally {
      setLoading(false);
    }
  };

  const featuredMember = team.find(m => m.is_featured);
  const staffMembers = team.filter(m => !m.is_featured);

  return (
    <div className="relative overflow-hidden min-h-screen dark:bg-canvas">
      <Helmet>
        <title>About Us - Digital Creatives Hub Iligan</title>
        <meta name="description" content="Meet the Digital Creatives Hub Iligan, a DTI Shared Service Facility for creatives, freelancers and small businesses." />
      </Helmet>
      <PageHeader title="A home for Iligan's creatives" sub="The Digital Creatives Hub is a Shared Service Facility (SSF) project, open 24/7." />

      <div className="mx-auto w-full max-w-[1120px] px-5 pb-12 sm:px-8 xl:px-0">
        {/* Story */}
        <div className="grid gap-10 border-t border-line pt-10 md:grid-cols-[1fr_300px] md:gap-20">
          <div className="space-y-5 text-lg leading-relaxed text-mute">
            <p>
              Established on <span className="font-semibold text-ink">April 28, 2025</span>, in partnership with <span className="font-semibold text-ink">LGU-Iligan City</span>, the Digital Creatives Hub is an official Shared Service Facility located at the <span className="font-semibold text-ink">2nd Floor, Mejia Building, Brgy. Pala-o, Iligan City</span>.
            </p>
            <p>
              Operating as a supportive, 24/7 collaborative workspace, the hub provides local talent and creative industries with premium workstations, meeting venues, makerspaces, and strategic mentorship to help them succeed in the digital global economy.
            </p>
          </div>
          <dl className="space-y-6">
            {[
              { icon: Calendar, k: 'Established', v: 'April 28, 2025' },
              { icon: Building2, k: 'Cooperator', v: 'LGU-Iligan City' },
              { icon: MapPin, k: 'Location', v: 'Brgy. Pala-o' },
            ].map((f) => (
              <div key={f.k} className="flex items-start gap-4">
                <f.icon className="mt-0.5 h-6 w-6 shrink-0 text-hub-blue" strokeWidth={1.75} aria-hidden="true" />
                <div><dt className="text-sm text-mute">{f.k}</dt><dd className="font-semibold text-ink">{f.v}</dd></div>
              </div>
            ))}
          </dl>
        </div>

        {/* Team Section */}
        <div className="mt-20">
          <h2 className="mb-10 text-[clamp(1.65rem,3.2vw,2.4rem)] font-semibold tracking-[-0.025em] text-ink">Our team</h2>

          {loading ? (
            <div className="flex justify-center py-12"><BrandedLoader /></div>
          ) : (
            <>
              {/* Featured Member (Hub Consultant) */}
              {featuredMember && (
                <div className="max-w-3xl mx-auto mb-12">
                  <div className="rounded-3xl border border-line bg-canvas p-8 md:p-10 text-center">
                    <div className="flex justify-center mb-6">
                      {featuredMember.image_url ? (
                        <img
                          src={featuredMember.image_url}
                          alt={featuredMember.name}
                          className="h-24 w-24 rounded-full object-cover shadow-lg border-4 border-white"
                        />
                      ) : (
                        <div className="h-24 w-24 rounded-full bg-orange-500 flex items-center justify-center text-white text-3xl font-semibold shadow-lg">
                          {featuredMember.name.charAt(0)}
                        </div>
                      )}
                    </div>
                    <h3 className="text-2xl font-semibold text-ink mb-2">{featuredMember.name}</h3>
                    <div className="space-y-2 mb-4">
                      {featuredMember.designations.map((des, idx) => (
                        <div key={idx}>
                          <p className="text-lg font-semibold text-hub-blue">{des.position}</p>
                          {des.department && (
                            <p className="text-sm text-mute">{des.department}</p>
                          )}
                        </div>
                      ))}
                    </div>
                    {featuredMember.bio && (
                      <p className="text-mute leading-relaxed max-w-2xl mx-auto">{featuredMember.bio}</p>
                    )}
                    {(featuredMember.email || featuredMember.phone) && (
                      <div className="mt-6 pt-6 border-t border-line">
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 text-sm text-mute">
                          {featuredMember.email && (
                            <a href={`mailto:${featuredMember.email}`} className="hover:text-hub-blue transition-colors">
                              {featuredMember.email}
                            </a>
                          )}
                          {featuredMember.email && featuredMember.phone && <span className="hidden sm:inline">•</span>}
                          {featuredMember.phone && (
                            <a href={`tel:${featuredMember.phone.replace(/\s/g, '')}`} className="hover:text-hub-blue transition-colors">
                              {featuredMember.phone}
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Staff Grid */}
              {staffMembers.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {staffMembers.map((member) => (
                    <div
                      key={member.id}
                      className="rounded-3xl border border-line bg-canvas p-6"
                    >
                      <div className="flex justify-center mb-4">
                        {member.image_url ? (
                          <img
                            src={member.image_url}
                            alt={member.name}
                            className="h-16 w-16 rounded-full object-cover shadow-md border-2 border-white"
                          />
                        ) : (
                          <div className="h-16 w-16 rounded-full bg-brand-800 flex items-center justify-center text-white text-xl font-semibold shadow-md">
                            {member.name.charAt(0)}
                          </div>
                        )}
                      </div>
                      <h3 className="text-xl font-semibold text-ink text-center mb-2">{member.name}</h3>
                      <div className="space-y-1 mb-3">
                        {member.designations.map((des, idx) => (
                          <div key={idx}>
                            <p className="text-sm font-semibold text-hub-blue text-center">{des.position}</p>
                            {des.department && (
                              <p className="text-xs text-mute text-center">{des.department}</p>
                            )}
                          </div>
                        ))}
                      </div>
                      {member.bio && (
                        <p className="text-sm text-mute text-center leading-relaxed">{member.bio}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {team.length === 0 && (
                <div className="text-center py-12 bg-white/50 dark:bg-tint/50 backdrop-blur-sm rounded-2xl">
                  <Users className="h-12 w-12 text-gray-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-mute">No team members found</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
