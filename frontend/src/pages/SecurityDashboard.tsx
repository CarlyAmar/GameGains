import React from 'react';
import SecurityDashboard from '../services/security/SecurityDashboard';

// Re-export the SecurityDashboard as a page component
const SecurityDashboardPage: React.FC = () => {
  return <SecurityDashboard />;
};

export default SecurityDashboardPage;