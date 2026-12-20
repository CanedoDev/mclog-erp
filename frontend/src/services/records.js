import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

export function useApiPage(key, load, filters = {}) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...key, { ...filters, page }],
    queryFn: () => load({ ...filters, page })
  });
  const pagination = query.data?.pagination;

  useEffect(() => {
    if (!pagination) return;
    const last = Math.max(1, pagination.totalPages);
    if (page > last) setPage(last);
  }, [page, pagination]);

  return { ...query, setPage, pagination, items: query.data?.items ?? [] };
}

export function calendarInput(value) {
  return value?.slice(0, 10) ?? '';
}

export function calendarDisplay(value) {
  return value ? calendarInput(value).split('-').reverse().join('/') : 'Não informada';
}

export function formError(error, fallback) {
  const details = Array.isArray(error?.details) ? error.details.map(item => item.message).filter(Boolean).join(' ') : '';
  return details || error?.message || fallback;
}
