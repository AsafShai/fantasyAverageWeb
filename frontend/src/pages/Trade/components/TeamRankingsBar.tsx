import React from 'react';
import { getHeatmapColor, getTextColor } from '../../../utils/colorUtils';
import { orderCategories } from '../../../utils/statOrder';
import { Table } from '../../../ui';

interface TeamRankingsBarProps {
  categoryRanks: Record<string, number>;
}

export const TeamRankingsBar: React.FC<TeamRankingsBarProps> = ({ categoryRanks }) => {
  // Column set comes from the API response (this league's actual scoring
  // categories), put in the app-wide stat order so it matches Standings.
  const categoryKeys = orderCategories(Object.keys(categoryRanks))
  const teamCount = Object.keys(categoryRanks).length > 0
    ? Math.max(...Object.values(categoryRanks))
    : 1

  const normalizeRank = (rank: number): number => {
    return teamCount > 1 ? (rank - 1) / (teamCount - 1) : 0.5;
  };

  return (
    <Table aria-label="Category ranks" size="own" head="own" className="w-full text-xs" boxClassName="mb-3 border border-line rounded-lg">
      <thead>
        <tr className="bg-sunken">
          {categoryKeys.map((key) => (
            <th
              scope="col"
              key={key}
              className="px-2 py-1 text-center font-semibold text-ink-3 border-r border-line last:border-r-0"
            >
              {key}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {categoryKeys.map((key) => {
            const rank = categoryRanks[key] || 0;
            const normalizedValue = normalizeRank(rank);
            const backgroundColor = getHeatmapColor(normalizedValue);
            const textColor = getTextColor(normalizedValue);

            return (
              <td
                key={key}
                className="px-2 py-1.5 text-center font-bold border-r border-line last:border-r-0"
                style={{
                  backgroundColor,
                  color: textColor,
                }}
              >
                {rank}
              </td>
            );
          })}
        </tr>
      </tbody>
    </Table>
  );
};
