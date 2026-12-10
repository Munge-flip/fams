import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ProgramCard from '../../components/ProgramCard';
import ProgramFilterChips from '../../components/ProgramFilterChips';
import { getPrograms } from '../../services/programService';
import { getApplications } from '../../services/applicationService';
import { latestApplicationForProgram } from '../../utils/applications';
import { applyProgramFilters, emptyFilters, filterOptions, hasActiveFilters } from '../../utils/programFilters';

const byDeadline = (first, second) => new Date(first.deadline) - new Date(second.deadline);

export default function Programs() {
  const [programs, setPrograms] = useState([]);
  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPrograms = async () => {
    try {
      setLoading(true);
      setError('');
      const [programsResponse, applicationsResponse] = await Promise.all([
        getPrograms(),
        getApplications(),
      ]);
      setPrograms(programsResponse.data);
      setApplications(applicationsResponse.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load available assistance programs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrograms();
  }, []);


  const options = useMemo(() => filterOptions(programs), [programs]);

  const filteredPrograms = useMemo(() => {
    const term = search.trim().toLowerCase();
    return applyProgramFilters([...programs].sort(byDeadline), filters)
      .filter((program) => !term || [program.title, program.description, program.eligibility, program.category]
        .some((value) => value?.toLowerCase().includes(term)));
  }, [programs, search, filters]);

  return (
    <main className="pb-24 md:pb-0">
        <Link className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-black underline underline-offset-4" to="/dashboard">Back to dashboard</Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-black">Aid programs</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">Browse all financial assistance programs that are currently open.</p>

        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
          <label className="block md:flex-1" htmlFor="all-program-search">
            <span className="sr-only">Search aid programs</span>
            <input
              className="block min-h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15"
              id="all-program-search"
              type="search"
              placeholder="Search programs, categories, or eligibility"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          {!loading && !error && (
            <ProgramFilterChips
              className="md:justify-end"
              options={options}
              filters={filters}
              onChange={(field, value) => setFilters((current) => ({ ...current, [field]: value }))}
              onClear={() => setFilters(emptyFilters)}
            />
          )}
        </div>

        {loading && <p className="mt-5 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600" role="status">Loading aid programs…</p>}
        {error && <div className="mt-5 flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"><p className="text-sm text-red-700" role="alert">{error}</p><button onClick={loadPrograms} className="min-h-10 rounded-lg bg-red-100 px-4 text-sm font-bold text-red-800 disabled:opacity-50" disabled={loading}>Retry</button></div>}
        {!loading && !error && filteredPrograms.length === 0 && <p className="mt-5 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">{search.trim() || hasActiveFilters(filters) ? 'No active programs match your search or filters. Try removing a filter.' : 'No active programs are available right now.'}</p>}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {!loading && !error && filteredPrograms.map((program) => <ProgramCard key={program._id} program={program} application={latestApplicationForProgram(applications, program._id)} />)}
        </div>
    </main>
  );
}
