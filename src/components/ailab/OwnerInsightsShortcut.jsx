import React from 'react';
import { BarChart3 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';

export default function OwnerInsightsShortcut({ user, onSelect, disabled }) {
  const isAdmin = Boolean(user?.id && user?.role === 'admin');
  const { data: allowed } = useQuery({
    queryKey: ['ownerInsightsAccess', user?.id],
    enabled: isAdmin,
    retry: false,
    queryFn: async () => {
      const { data } = await base44.functions.invoke('keystoneChat', { action: 'checkOwnerInsightsAccess' });
      return data?.allowed === true;
    },
  });
  if (!isAdmin || !allowed) return null;
  return <Button type="button" variant="outline" size="sm" className="mt-4 gap-2" disabled={disabled}
    onClick={() => onSelect('/insights Summarise my subscriber and publishing activity.')}>
    <BarChart3 className="h-4 w-4" /> Summarise my admin insights
  </Button>;
}