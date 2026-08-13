import { Link } from 'react-router-dom';

export default function AdminPanel() {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Admin Panel</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          to="/admin/users"
          className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
        >
          <h2 className="text-lg font-semibold text-gray-900">User Management</h2>
          <p className="mt-1 text-sm text-gray-500">List, create, edit, and deactivate user accounts and roles.</p>
        </Link>

        <div className="rounded-lg border border-gray-200 bg-white p-6 opacity-60">
          <h2 className="text-lg font-semibold text-gray-900">System Settings</h2>
          <p className="mt-1 text-sm text-gray-500">Coming soon: global refresh defaults, provider configuration.</p>
        </div>
      </div>
    </div>
  );
}
