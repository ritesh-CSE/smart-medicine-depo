import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Activity, BedDouble, Building2, Droplets, MapPin, Pill, Search, ShieldCheck, Store } from 'lucide-react';
import { publicService } from '../services/publicService';
import { StatCard } from '../components/ui/StatCard';
import { ErrorState, LoadingState } from '../components/ui/States';

const modules = [
  { icon: Search, title: 'Medicine availability', text: 'Search by brand or generic name and see which approved pharmacies report stock, price and when it was last verified.' },
  { icon: Pill, title: 'Rare medicine locator', text: 'Find hard-to-source medicines ranked by availability, distance and data freshness.' },
  { icon: Droplets, title: 'Blood availability', text: 'Check units reported per blood group at nearby blood banks. No donor information is ever shown.' },
  { icon: BedDouble, title: 'Emergency beds', text: 'See general, ICU and emergency bed availability reported by hospitals.' },
  { icon: MapPin, title: 'Maps & navigation', text: 'Distances use stored facility coordinates; open directions in your map app.' },
  { icon: Activity, title: 'Shortage prediction', text: 'A Random Forest model estimates the risk of a medicine shortage in the coming week.' },
];

function LiveStats() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['public-stats'],
    queryFn: publicService.getStats,
  });

  if (isLoading) return <LoadingState label="Loading live platform figures…" />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <StatCard icon={Pill} label="Medicines in catalogue" value={data.medicines} />
      <StatCard icon={Store} label="Approved pharmacies" value={data.approvedPharmacies} />
      <StatCard icon={Building2} label="Approved hospitals" value={data.approvedHospitals} />
      <StatCard icon={Droplets} label="Approved blood banks" value={data.approvedBloodBanks} />
      <StatCard icon={BedDouble} label="Emergency beds reported free" value={data.availableEmergencyBeds} hint="Confirm with the hospital" />
    </div>
  );
}

function HeroActions() {
  const { user } = useAuth();
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      <Link to="/search" className="btn-primary bg-white text-navy-900 hover:bg-slate-100">
        Find a medicine
      </Link>
      {user ? (
        <Link to="/dashboard" className="btn-primary bg-teal-500 text-navy-950 hover:bg-teal-400">
          Go to my dashboard
        </Link>
      ) : (
        <>
          <Link to="/register" className="btn-primary bg-teal-500 text-navy-950 hover:bg-teal-400">
            Create a free account
          </Link>
          <Link to="/login" className="btn-secondary border-white/30 bg-white/10 text-white hover:bg-white/20">
            Log in
          </Link>
        </>
      )}
    </div>
  );
}

export function LandingPage() {
  return (
    <>
      <section className="bg-gradient-to-br from-navy-900 via-navy-800 to-teal-800 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-100">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Availability discovery, not medical advice
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            Find medicines, blood and emergency beds near you
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-navy-100">
            One place to see what nearby pharmacies, blood banks and hospitals report as available, with the time each
            figure was last updated, so you know what to confirm before you travel.
          </p>
          <HeroActions />
        </div>
      </section>

      <section className="mx-auto -mt-10 max-w-7xl px-4 sm:px-6" aria-labelledby="stats-heading">
        <h2 id="stats-heading" className="sr-only">
          Live platform figures
        </h2>
        <LiveStats />
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="modules-heading">
        <h2 id="modules-heading" className="text-2xl font-bold text-navy-900">
          What the platform covers
        </h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map(({ icon: Icon, title, text }) => (
            <article key={title} className="card p-6">
              <Icon className="h-6 w-6 text-teal-600" aria-hidden />
              <h3 className="mt-3 font-semibold text-navy-900">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
