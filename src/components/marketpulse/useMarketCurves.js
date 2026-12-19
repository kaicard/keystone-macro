import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export function useMarketCurves() {
  return useQuery({
    queryKey: ['market-curves'],
    queryFn: async () => {
      const { data } = await base44.functions.invoke('marketCurves', {});
      return data;
    },
    staleTime: 60 * 60 * 1000,
    refetchInterval: 60 * 60 * 1000,
    retry: false,
  });
}