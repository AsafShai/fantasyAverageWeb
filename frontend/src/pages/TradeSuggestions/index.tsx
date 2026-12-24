import React, { useState, useMemo } from 'react';
import { usePersistedState } from '../../hooks/usePersistedState';
import { TeamSelector } from './components/TeamSelector';
import { TradeSuggestionCard } from './components/TradeSuggestionCard';
import { useGetTradeSuggestionsQuery } from '../../store/api/fantasyApi';
import LoadingSpinner from '../../components/LoadingSpinner';
import type { Team, TradeSuggestionsResponse } from '../../types/api';
import { Heading, Card, Button, Toggle } from '../../ui'

type ViewMode = 'totals' | 'averages';

const getErrorMessage = (error: unknown): string => {
  if (!error) return 'An error occurred';
  
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const errorData = (error as { data?: unknown }).data;
    if (errorData && typeof errorData === 'object' && errorData !== null && 'message' in errorData) {
      const message = (errorData as { message?: unknown }).message;
      if (typeof message === 'string') return message;
    }
  }
  
  if (error instanceof Error) {
    return error.message;
  }
  
  if (typeof error === 'string') {
    return error;
  }
  
  return 'An error occurred';
};

export const TradeSuggestions: React.FC = () => {
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [viewMode, setViewMode] = usePersistedState<ViewMode>('tradeSuggestions.viewMode', 'totals');
  const [shouldFetch, setShouldFetch] = useState<boolean>(false);

  const {
    data: suggestions,
    isLoading: queryLoading,
    error,
    refetch,
  } = useGetTradeSuggestionsQuery(selectedTeam?.team_id ?? 0, {
    skip: !selectedTeam || !shouldFetch,
  });

  const isAnalyzing = shouldFetch && queryLoading;

  const effectiveSuggestions = useMemo((): TradeSuggestionsResponse | null => {
    if (!selectedTeam || !shouldFetch) return null;
    if (queryLoading) return null;
    return suggestions ?? null;
  }, [selectedTeam, shouldFetch, queryLoading, suggestions]);

  const handleTeamSelect = (team: Team | null): void => {
    setSelectedTeam(team);
    setShouldFetch(false);
  };

  const handleGenerateTrades = (): void => {
    if (!selectedTeam || isAnalyzing) return;
    setShouldFetch(true);
    refetch();
  };

  const handleReset = (): void => {
    setSelectedTeam(null);
    setShouldFetch(false);
  };

  const handleRetry = (): void => {
    if (!selectedTeam || isAnalyzing) return;
    setShouldFetch(true);
    refetch();
  };

  const handleGenerateNew = (): void => {
    if (!selectedTeam || isAnalyzing) return;
    setShouldFetch(true);
    refetch();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="text-center mb-8">
        <Heading as="h1" size="hero" brand className="mb-3">
          🤖 AI Trade Suggestions
        </Heading>
        <p className="text-ink-4 max-w-2xl mx-auto">
          Select your team and let our AI analyze your needs to suggest optimal trades with other teams
        </p>
      </div>

      <div className="flex justify-center mb-6">
        <Card look="outlined" className="shadow-sm p-1">
          <Toggle look="tabs" on={viewMode === 'totals'}
            onClick={() => setViewMode('totals')}
            className="px-4 py-2 text-sm font-medium"
          >
            📊 Total Stats
          </Toggle>
          <Toggle look="tabs" on={viewMode === 'averages'}
            onClick={() => setViewMode('averages')}
            className="px-4 py-2 text-sm font-medium"
          >
            📈 Per Game Averages
          </Toggle>
        </Card>
      </div>

      {!effectiveSuggestions && !isAnalyzing && (
        <div className="max-w-md mx-auto mb-8">
          <TeamSelector
            selectedTeam={selectedTeam}
            onTeamSelect={handleTeamSelect}
            disabled={isAnalyzing}
          />
          
          {selectedTeam && (
            <div className="mt-4 text-center">
              <Button
                variant="primary"
                size="lg"
                onClick={handleGenerateTrades}
                disabled={isAnalyzing}
                className="rounded-lg disabled:bg-mark disabled:opacity-100"
              >
                {isAnalyzing ? 'Generating...' : 'Generate Trade Suggestions'}
              </Button>
            </div>
          )}
        </div>
      )}

      {isAnalyzing && (
        <div className="max-w-2xl mx-auto">
          <Card look="raised" className="p-8">
            <div className="text-center">
              <div className="text-4xl mb-4">🤖</div>
              <Heading size="page" className="mb-2">
                AI Analyzing Trades for {selectedTeam?.team_name}
              </Heading>
              <p className="text-ink-4 mb-6">
                Our AI is working hard to find the best trade opportunities for your team
              </p>
              <LoadingSpinner />
              <p className="text-sm text-muted mt-4">
                This usually takes 10-15 seconds. Please don't refresh the page.
              </p>
            </div>
          </Card>
        </div>
      )}

      {error && (
        <div className="max-w-md mx-auto mb-8">
          <div className="bg-tint-red border border-line-red rounded-lg p-4 text-center">
            <div className="text-danger font-medium mb-2">Failed to Generate Trades</div>
            <div className="text-danger text-sm mb-3">
              {getErrorMessage(error)}
            </div>
            <Button variant="danger" size="md" onClick={handleRetry} className="font-normal">
              Try Again
            </Button>
          </div>
        </div>
      )}

      {effectiveSuggestions && (
        <div className="space-y-6">
          <div className="text-center">
            <Heading className="mb-2">
              Trade Suggestions for {effectiveSuggestions.user_team.team_name}
            </Heading>
            <div className="flex justify-center space-x-4">
              <button
                onClick={handleGenerateNew}
                disabled={isAnalyzing}
                className="text-accent hover:text-accent-hover font-medium disabled:text-faint disabled:cursor-not-allowed"
              >
                {isAnalyzing ? '⏳ Generating...' : '🔄 Generate New Suggestions'}
              </button>
              <span className="text-ghost">|</span>
              <button
                onClick={handleReset}
                disabled={isAnalyzing}
                className="text-ink-4 hover:text-ink-3 font-medium disabled:text-faint disabled:cursor-not-allowed"
              >
                ← Select Different Team
              </button>
            </div>
          </div>

          <div className="grid gap-6 lg:gap-8">
            {effectiveSuggestions.trade_suggestions.map((suggestion, index) => (
              <TradeSuggestionCard
                key={`${suggestion.opponent_team.team_id}-${index}`}
                suggestion={suggestion}
                userTeam={effectiveSuggestions.user_team}
                index={index + 1}
                viewMode={viewMode}
              />
            ))}
          </div>
        </div>
      )}

      {!selectedTeam && !isAnalyzing && !effectiveSuggestions && (
        <div className="text-center py-16">
          <div className="text-6xl mb-6">🤝</div>
          <Heading as="h3" className="font-semibold text-ink-2 mb-2">
            Ready to Find Great Trades?
          </Heading>
          <p className="text-ink-4">
            Select your team above to get AI-powered trade recommendations
          </p>
        </div>
      )}
    </div>
  );
};

export default TradeSuggestions;