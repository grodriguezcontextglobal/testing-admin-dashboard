import { useQueries } from "@tanstack/react-query";
import { devitrakApiPlatform } from "../../api/devitrakApi";
import {
  buildCompaniesQuery,
  normalizeCompaniesResponse,
} from "../../pages/platform/utils/platformClients";
import {
  CLIENT_STATUS_SLICES,
  clientsByStatus,
} from "../../pages/platform/utils/clientsByStatus";
import { retryPlatformQuery } from "../../pages/platform/utils/platformQuery";

/**
 * How many client companies sit in each status, for the Overview donut.
 *
 * There is no counts endpoint. `GET /api/platform/companies` answers one page
 * plus a `total` for the filter it was given, so this asks once per status
 * with `limit=1` and keeps only the total. Four small requests, cached by
 * react-query under the same key the list uses, and the number is the
 * server's own rather than a tally of the rows that happen to be on screen.
 *
 * `reported` is false unless all four answered with a total they actually
 * sent. The partial case is the dangerous one: three statuses still draw a
 * full circle and still print a total in the middle, and the picture gives no
 * sign that a slice is missing.
 *
 * The day the backend offers a real counts route, this hook is where that
 * swap happens and nothing above it changes.
 */
export const usePlatformClientCounts = ({ enabled = true } = {}) => {
  const results = useQueries({
    queries: CLIENT_STATUS_SLICES.map((slice) => ({
      queryKey: ["platform", "companies", "count", slice.key],
      queryFn: () =>
        devitrakApiPlatform.get("/companies", {
          params: buildCompaniesQuery({ status: slice.key, page: 1, limit: 1 }),
        }),
      enabled,
      retry: retryPlatformQuery,
      staleTime: 60_000,
    })),
  });

  const isLoading = results.some((result) => result.isLoading);
  const isError = results.some((result) => result.isError);

  const counts = {};
  results.forEach((result, index) => {
    const { total, totalReported } = normalizeCompaniesResponse(result.data?.data);
    if (totalReported) counts[CLIENT_STATUS_SLICES[index].key] = total;
  });

  return {
    isLoading,
    isError,
    error: results.find((result) => result.isError)?.error,
    // All four, because one of them failing is what put the error on screen
    // and the retry button has to be able to clear it.
    refetch: () => Promise.all(results.map((result) => result.refetch())),
    ...clientsByStatus(counts),
  };
};

export default usePlatformClientCounts;
