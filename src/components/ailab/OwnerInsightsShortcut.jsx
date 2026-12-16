import React from 'react';
import { BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function OwnerInsightsShortcut({ user, onSelect, disabled }) {
  if (user?.id !== '69b9efd1e34861737a4d8958' || user?.role !== 'admin') return null;
  return <Button type="button" variant="outline" size="sm" className="mt-4 gap-2" disabled={disabled}
    onClick={() => onSelect('/insights Summarise my subscriber and publishing activity.')}>
    <BarChart3 className="h-4 w-4" /> Summarise my admin insights
  </Button>;
}