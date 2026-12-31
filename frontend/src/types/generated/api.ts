// Generated from the backend's OpenAPI schema. Do not edit: change the backend
// model, then run `npm run api:types`. The app imports these types through
// src/types and src/minigames/types.ts.

export interface paths {
    "/api/rankings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Rankings
         * @description Get league rankings with optional sorting and date range filtering
         */
        get: operations["get_rankings_api_rankings_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Teams List
         * @description Get list of all teams
         */
        get: operations["get_teams_list_api_teams__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/{team_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Team Detail
         * @description Get detailed stats for a specific team
         */
        get: operations["get_team_detail_api_teams__team_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/{team_id}/players": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Team Players
         * @description Get list of players for a specific team by team ID
         */
        get: operations["get_team_players_api_teams__team_id__players_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/{team_id}/roster-day": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Team Roster Day
         * @description The team's lineup at that day's lock, each player's stat line that day,
         *     and the adds/drops/trades that took effect on it. Past days are read from
         *     the database (fetched from ESPN and stored the first time); today is live.
         */
        get: operations["get_team_roster_day_api_teams__team_id__roster_day_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/{team_id}/roster-nights": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Team Roster Nights
         * @description For every past night of the season: how many players on the team's roster
         *     that night had an NBA game, and how many of them were on a back-to-back.
         *     `loading` says that missing nights are being read: ask again in a few seconds.
         */
        get: operations["get_team_roster_nights_api_teams__team_id__roster_nights_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Today Hub
         * @description Dashboard hub: rank movers vs yesterday, roster health, tonight's slate.
         *
         *     Never 503s — every part of the hub is fail-open inside the service.
         */
        get: operations["get_today_hub_api_league_today_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/recap-night": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Recap Night
         * @description The daily recap's night: the newest night whose games, Boom or Bust
         *     and standings are all in, and the newest night in the nightly ledger.
         */
        get: operations["get_recap_night_api_league_recap_night_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/rank-changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Rank Changes
         * @description Each team's move since the previous stored scoring period: places,
         *     roto points per category and in total, and games played.
         */
        get: operations["get_rank_changes_api_league_rank_changes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get League Summary
         * @description Get league overview and summary statistics
         */
        get: operations["get_league_summary_api_league_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/shots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get League Shots
         * @description Get league-wide shooting statistics
         */
        get: operations["get_league_shots_api_league_shots_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/lineup-slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Lineup Slots
         * @description Every rostered player's current lineup slot, all teams
         */
        get: operations["get_lineup_slots_api_league_lineup_slots_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/draft-report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Draft Report
         * @description Get draft picks joined to player and team names for the draft report card
         */
        get: operations["get_draft_report_api_league_draft_report_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/activity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get League Activity
         * @description Every add, drop, waiver claim and trade this season, plus what each side
         *     of each trade got while the players were on its roster.
         */
        get: operations["get_league_activity_api_league_activity_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/activity/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Latest Moves
         * @description The most recent moves only, for the Today card.
         */
        get: operations["get_latest_moves_api_league_activity_latest_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/league/players/{player_id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Player League History
         * @description One player's drafts, adds, waiver claims, drops and trades in this league
         *     this season, plus which team had him when. Lineup moves are left out.
         */
        get: operations["get_player_league_history_api_league_players__player_id__history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/analytics/heatmap": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Heatmap
         * @description Get heatmap data for visualization
         */
        get: operations["get_heatmap_api_analytics_heatmap_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/analytics/over-time": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Over Time
         * @description Get team stats/rankings over time for time-series chart
         */
        get: operations["get_over_time_api_analytics_over_time_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/players/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get All Players
         * @description Get all players including free agents and waivers with pagination
         */
        get: operations["get_all_players_api_players__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/injuries/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Injuries
         * @description Return the current in-memory injury report.
         */
        get: operations["get_injuries_api_injuries__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/injuries/badges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Injury Badges
         * @description Every player's injury badge for one day: the NBA report's status when his
         *     team has submitted it for that day's game, otherwise ESPN's status (marked
         *     source="espn"). Days before today have no badges, except last night's report
         *     until 09:00 ET: its late games are still on after midnight.
         */
        get: operations["get_injury_badges_api_injuries_badges_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/injuries/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Notifications
         * @description Return the last 50 stored notifications.
         */
        get: operations["get_notifications_api_injuries_notifications_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/injuries/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Injury Status */
        get: operations["get_injury_status_api_injuries_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/injuries/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Injury Stream
         * @description SSE endpoint — pushes InjuryNotification events to connected clients.
         */
        get: operations["injury_stream_api_injuries_stream_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/estimator/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Estimator Results */
        get: operations["get_estimator_results_api_estimator_results_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-teams/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Nba Teams */
        get: operations["list_nba_teams_api_nba_teams__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-teams/{team_id}/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Results
         * @description This season's finished games for the team, in date order, with final scores.
         */
        get: operations["get_results_api_nba_teams__team_id__results_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-teams/{team_id}/depthchart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Depth Chart */
        get: operations["get_depth_chart_api_nba_teams__team_id__depthchart_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-teams/{team_id}/b2b-rest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get B2B Rest
         * @description Depth-chart players who sat one leg of completed team B2B sets this season.
         */
        get: operations["get_b2b_rest_api_nba_teams__team_id__b2b_rest_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-players/{player_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Nba Player */
        get: operations["get_nba_player_api_nba_players__player_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-players/{player_id}/games": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Nba Player Games */
        get: operations["get_nba_player_games_api_nba_players__player_id__games_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-players/{player_id}/seasons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Nba Player Seasons
         * @description Per-game averages for the player's last `limit` completed regular seasons (ESPN).
         */
        get: operations["get_nba_player_seasons_api_nba_players__player_id__seasons_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba-players/{player_id}/stats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Nba Player Stats */
        get: operations["get_nba_player_stats_api_nba_players__player_id__stats_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/minigames/players": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Minigame Players */
        get: operations["get_minigame_players_api_minigames_players_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/minigames/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Minigame Teams */
        get: operations["get_minigame_teams_api_minigames_teams_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/minigames/{game_slug}/leaderboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Leaderboard */
        get: operations["get_leaderboard_api_minigames__game_slug__leaderboard_get"];
        put?: never;
        /** Submit Leaderboard */
        post: operations["submit_leaderboard_api_minigames__game_slug__leaderboard_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/minigames/{game_slug}/leaderboard/qualify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Qualify Leaderboard */
        post: operations["qualify_leaderboard_api_minigames__game_slug__leaderboard_qualify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/minigames/who-am-i/feedback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Who Am I Feedback */
        post: operations["who_am_i_feedback_api_minigames_who_am_i_feedback_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/matchups/dates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Known Game Dates
         * @description Game dates present in the feature store (newest first) — the options
         *     the what-if slate picker offers, so users never guess a date. The UI only
         *     shows these behind the past-slates feature flag (off in production).
         */
        get: operations["get_known_game_dates_api_matchups_dates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/matchups/upcoming-dates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Upcoming Game Dates
         * @description The next 5 game days on the schedule (ISO dates) — the default slate
         *     options shown to every user.
         */
        get: operations["get_upcoming_game_dates_api_matchups_upcoming_dates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/matchups/current-slate-date": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Current Slate Date
         * @description ISO date the default "Upcoming (live)" view currently resolves to, or
         *     None in the offseason. Independent of /today's player list — that list
         *     can be empty even when a real slate date is known (or vice versa isn't
         *     possible, but the two must never be inferred from each other), so the UI
         *     needs this to label the picker correctly in every state.
         */
        get: operations["get_current_slate_date_api_matchups_current_slate_date_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/matchups/today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Matchups Today */
        get: operations["get_matchups_today_api_matchups_today_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/matchups/team-minutes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Team Minutes
         * @description What-if for one team of the upcoming slate, or of a coming game day: its players' default minutes
         *     and projections when exactly ``out`` do not play. The visitor's own view of
         *     who plays; nothing is stored.
         */
        post: operations["team_minutes_api_matchups_team_minutes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/projections/player/{player_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Player Next Game Projection */
        get: operations["player_next_game_projection_api_projections_player__player_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/projections/predict": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Predict Projection */
        post: operations["predict_projection_api_projections_predict_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/feature-store/players": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Players */
        get: operations["get_players_api_feature_store_players_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/feature-store/players/{player_id}/state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Player State */
        get: operations["get_player_state_api_feature_store_players__player_id__state_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/feature-store/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Teams */
        get: operations["get_teams_api_feature_store_teams_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/feature-store/teams/{team_id}/state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Team State */
        get: operations["get_team_state_api_feature_store_teams__team_id__state_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/regression": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Shooting Regression */
        get: operations["get_shooting_regression_api_trends_regression_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/minutes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Minutes Movers */
        get: operations["get_minutes_movers_api_trends_minutes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Usage Role */
        get: operations["get_usage_role_api_trends_usage_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Category Movers */
        get: operations["get_category_movers_api_trends_categories_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/player/{player_id}/gamelog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Player Game Log */
        get: operations["get_player_game_log_api_trends_player__player_id__gamelog_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/trends/player/{player_id}/shooting-breakdown": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Player Shooting Breakdown
         * @description The player page's Shooting tab: the time frame (this season by default)
         *     against both Baseline choices, with the luck test; areas, shot types and
         *     shot quality once ESPN shots are stored, compared with last season.
         */
        get: operations["get_player_shooting_breakdown_api_trends_player__player_id__shooting_breakdown_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/schedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Season Schedule */
        get: operations["season_schedule_api_nba_schedule_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/next-games": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Next Games
         * @description Every NBA team's next game: the season schedule is too heavy to load just for that.
         */
        get: operations["next_games_api_nba_next_games_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/season": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Season Window
         * @description Regular-season first and last game dates, for the box-score calendar.
         */
        get: operations["season_window_api_nba_season_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/scoreboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Scoreboard
         * @description One night's games. With no date, the current night: the latest one a
         *     counting game has tipped off on, with `next_tip`, the next night's first tip.
         */
        get: operations["scoreboard_api_nba_scoreboard_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/scoreboard/values": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Scoreboard Values */
        get: operations["scoreboard_values_api_nba_scoreboard_values_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/games/{game_id}/boxscore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Boxscore */
        get: operations["boxscore_api_nba_games__game_id__boxscore_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/with-without/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Teams
         * @description The 30 NBA teams, flagging those with a player Out on today's report.
         */
        get: operations["teams_api_nba_with_without_teams_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/nba/with-without/{team_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Team
         * @description One team's season, game by game, for the With / Without page.
         */
        get: operations["team_api_nba_with_without__team_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/adp/index": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Adp Index */
        get: operations["get_adp_index_api_adp_index_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/adp/movers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Adp Movers
         * @description Biggest risers/fallers per site (plus Blend) between two stored snapshots.
         */
        get: operations["get_adp_movers_api_adp_movers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/adp/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Refresh Adp
         * @description Re-fetch one provider (or all of them) now, ignoring the 24h TTL.
         *
         *     Public, and each call scrapes the ADP sites, so all callers share one limit.
         */
        post: operations["refresh_adp_api_adp_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/adp/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Adp */
        get: operations["get_adp_api_adp__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/adp": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Adp */
        get: operations["get_adp_api_adp_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surprises/dates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Dates
         * @description Nights with results, newest first.
         */
        get: operations["get_dates_api_surprises_dates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surprises/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Latest */
        get: operations["get_latest_api_surprises_latest_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surprises/period": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Period
         * @description Booms and busts from ``start`` to ``end`` (inclusive): every
         *     player-night at least ``min_score`` from 0, one row per player-night.
         */
        get: operations["get_period_api_surprises_period_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surprises/{game_date}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Night */
        get: operations["get_night_api_surprises__game_date__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/client-errors": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Report Client Error
         * @description One log line per crash seen in a browser. The body is read by hand
         *     because the page sends it as text/plain, which needs no CORS preflight.
         */
        post: operations["report_client_error_api_client_errors_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Root */
        get: operations["root__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health Check */
        get: operations["health_check_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * @description One line of the league activity feed. For a trade, team_id/added are one
         *     side and other_team_id/dropped are the other side (what each team received).
         */
        ActivityMove: {
            id: string;
            /** @enum {string} */
            kind: "add" | "drop" | "waiver" | "trade_drop" | "trade";
            /** Format: date-time */
            at: string;
            team_id: number;
            other_team_id: number | null;
            trade_id: string | null;
            added: components["schemas"]["ActivityPlayer"][];
            dropped: components["schemas"]["ActivityPlayer"][];
        };
        ActivityPlayer: {
            player_id: number;
            name: string;
        };
        ActivityTeam: {
            team_id: number;
            name: string;
            abbrev: string;
        };
        /** @description Lightweight row for the rankings board (no photos, site ADPs, or stats). */
        AdpIndexPlayer: {
            id: string;
            espn_id: number | null;
            name: string;
            team_abbr: string | null;
            positions: string[];
            blend: number | null;
            blend_rank: number | null;
            ranking_blend: number | null;
            ranking_blend_rank: number | null;
            /** @default false */
            fringe: boolean;
        };
        AdpIndexResponse: {
            season_label: string;
            updated_at: string;
            teams: string[];
            players: components["schemas"]["AdpIndexPlayer"][];
            /** @default 0 */
            total: number;
        };
        /**
         * @description One player's change between two snapshots. `delta` is positive when he moved up
         *     (a lower ADP or ranking), matching how risers are read.
         */
        AdpMover: {
            id: string;
            espn_id: number | null;
            name: string;
            team_abbr: string | null;
            photo_url: string | null;
            positions: string[];
            from_value: number | null;
            to_value: number | null;
            delta: number | null;
        };
        AdpMoversResponse: {
            metric: string;
            mode: string;
            from_date: string | null;
            to_date: string | null;
            top: number | null;
            sections: components["schemas"]["AdpMoversSection"][];
            history: components["schemas"]["AdpSnapshotHistory"][];
        };
        /** @description Movers for one site, or for the Blend of the selected sites (key "blend"). */
        AdpMoversSection: {
            key: string;
            label: string;
            from_date: string | null;
            to_date: string | null;
            /** @default 0 */
            compared: number;
            risers: components["schemas"]["AdpMover"][];
            fallers: components["schemas"]["AdpMover"][];
            entered: components["schemas"]["AdpMover"][];
            exited: components["schemas"]["AdpMover"][];
            note: string | null;
        };
        AdpPlayer: {
            id: string;
            espn_id: number | null;
            name: string;
            team: string | null;
            team_abbr: string | null;
            photo_url: string | null;
            positions: string[];
            espn: components["schemas"]["SiteAdp"];
            fantrax: components["schemas"]["SiteAdp"];
            sleeper: components["schemas"]["SiteAdp"];
            yahoo: components["schemas"]["SiteAdp"];
            blend: number | null;
            blend_rank: number | null;
            spread: number | null;
            ranking_blend: number | null;
            ranking_blend_rank: number | null;
            ranking_spread: number | null;
            /** @default false */
            fringe: boolean;
            last_year: components["schemas"]["LastYearStats"] | null;
            projection: components["schemas"]["LastYearStats"] | null;
        };
        AdpResponse: {
            season_label: string;
            updated_at: string;
            last_year_season: string | null;
            projection_season: string | null;
            sources: {
                [key: string]: string;
            };
            providers: components["schemas"]["ProviderMeta"][];
            players: components["schemas"]["AdpPlayer"][];
            teams: string[];
            /** @default 0 */
            total: number;
            /** @default 1 */
            page: number;
            /** @default 50 */
            page_size: number;
            /** @default 1 */
            total_pages: number;
            /** @default 0 */
            offset: number;
        };
        /**
         * @description Which days a provider has stored data for, and on which of them the active
         *     metric actually changed (for rankings: the site's update dates).
         */
        AdpSnapshotHistory: {
            key: string;
            label: string;
            first_date: string | null;
            last_date: string | null;
            change_dates: string[];
        };
        AverageStats: {
            fg_percentage: number;
            ft_percentage: number;
            three_pm: number;
            ast: number;
            reb: number;
            stl: number;
            blk: number;
            pts: number;
            gp: number;
            stats: {
                [key: string]: number;
            } | null;
        };
        B2bLegSummary: {
            date: string;
            opponent_abbreviation: string;
            won: boolean | null;
            player_played: boolean;
            player_minutes: number | null;
        };
        B2bSetSummary: {
            split: boolean;
            b2b_index: number;
            legs: components["schemas"]["B2bLegSummary"][];
        };
        BoxDidNotPlay: {
            player_id: string;
            name: string;
            jersey: string;
            position: string;
            reason: string;
        };
        BoxPlay: {
            id: string;
            period: number;
            clock: string;
            wallclock: string;
            text: string;
            team_id: string;
            scoring: boolean;
            points: number;
            away_score: number;
            home_score: number;
            /** @enum {string} */
            kind: "score" | "sub" | "period" | "timeout" | "play";
            athlete_ids: string[];
        };
        BoxPlayerLine: {
            min: string;
            usg: string;
            pts: string;
            fg: string;
            fg3: string;
            ft: string;
            reb: string;
            ast: string;
            tov: string;
            stl: string;
            blk: string;
            oreb: string;
            dreb: string;
            pf: string;
            plus_minus: string;
            player_id: string;
            name: string;
            jersey: string;
            position: string;
            ejected: boolean;
            on_court: boolean;
        };
        BoxScoreGame: {
            game_id: string;
            /** @enum {string} */
            status: "scheduled" | "live" | "final";
            status_detail: string;
            start_time: string;
            broadcast: string;
            venue: string;
            away: components["schemas"]["BoxTeamSide"];
            home: components["schemas"]["BoxTeamSide"];
            odds: components["schemas"]["GameOdds"] | null;
            counts: boolean;
        };
        BoxScoreboard: {
            date: string;
            games: components["schemas"]["BoxScoreGame"][];
        };
        BoxShooting: {
            fg_pct: string;
            fg3_pct: string;
            ft_pct: string;
            points_in_paint: string;
            fast_break_points: string;
            turnover_points: string;
            largest_lead: string;
        };
        BoxTeamBox: {
            team_id: string;
            name: string;
            short_name: string;
            abbreviation: string;
            logo: string;
            color: string;
            record: string;
            score: number | null;
            winner: boolean;
            linescores: string[];
            starters: components["schemas"]["BoxPlayerLine"][];
            bench: components["schemas"]["BoxPlayerLine"][];
            did_not_play: components["schemas"]["BoxDidNotPlay"][];
            totals: components["schemas"]["BoxTeamTotals"];
            shooting: components["schemas"]["BoxShooting"];
        };
        BoxTeamSide: {
            team_id: string;
            name: string;
            short_name: string;
            abbreviation: string;
            logo: string;
            color: string;
            record: string;
            score: number | null;
            winner: boolean;
        };
        /** @description The team's own line. usg and plus_minus are always blank. */
        BoxTeamTotals: {
            min: string;
            usg: string;
            pts: string;
            fg: string;
            fg3: string;
            ft: string;
            reb: string;
            ast: string;
            tov: string;
            stl: string;
            blk: string;
            oreb: string;
            dreb: string;
            pf: string;
            plus_minus: string;
        };
        CategoryMoverItem: {
            player_id: number;
            player_name: string;
            pro_team: string;
            position: string;
            fantasy_status: string;
            games_last_15d: number;
            season_gp: number;
            window_gp: number;
            season_mpg: number;
            window_mpg: number;
            low_sample: boolean;
            stats: components["schemas"]["CategoryStatItem"][];
        };
        CategoryResponse: {
            items: components["schemas"]["CategoryMoverItem"][];
            window_days: number;
            last_updated: string;
            league_categories: string[];
            reverse_categories: string[];
            min_season_gp: number;
            min_window_gp: number;
            min_delta: {
                [key: string]: number;
            };
        };
        /**
         * @description One counting category for one player: window per-game average vs the
         *     season's (window included, like Minutes Movers). flagged means the change,
         *     up or down, reached the category's min_delta.
         */
        CategoryStatItem: {
            /** @enum {string} */
            cat: "PTS" | "REB" | "AST" | "3PM" | "STL" | "BLK" | "TO";
            season_avg: number;
            window_avg: number;
            delta: number;
            flagged: boolean;
        };
        /**
         * @description The scoreboard with no date: the latest night a counting game tipped off on.
         *     next_tip is the next night's first tip, None when none is scheduled soon.
         */
        CurrentNight: {
            date: string;
            games: components["schemas"]["BoxScoreGame"][];
            next_tip: string | null;
        };
        DefRanks: {
            pts: number;
            reb: number;
            ast: number;
            stl: number;
            blk: number;
            three_pm: number;
            fg_pct: number;
        };
        DefValues: {
            pts: number;
            reb: number;
            ast: number;
            stl: number;
            blk: number;
            three_pm: number;
            fg_pct: number;
        };
        DepthChartPlayer: {
            id: string;
            display_name: string;
            short_name: string;
            injury: components["schemas"]["InjuryInfo"] | null;
        };
        DepthChartPosition: {
            abbreviation: string;
            display_name: string;
            players: components["schemas"]["DepthChartPlayer"][];
        };
        DraftPick: {
            pick: number;
            round: number;
            team_id: number;
            team_name: string;
            player_name: string;
            player_id: number | null;
        };
        DraftReport: {
            picks: components["schemas"]["DraftPick"][];
        };
        EstimatorResults: {
            predictions: components["schemas"]["TeamPrediction"][];
            rankings: components["schemas"]["TeamRanking"][];
            rank_probabilities: components["schemas"]["TeamRankProbability"][];
            as_of_date: string;
            elapsed_ms: number;
        };
        /** @description Who owned a player that night. fantasy_team None: a free agent. */
        FantasyNightContext: {
            fantasy_team: string | null;
            fantasy_team_name: string | null;
            lineup_slot: string | null;
            started: boolean | null;
        };
        GameBoxScore: {
            game_id: string;
            /** @enum {string} */
            status: "scheduled" | "live" | "final";
            status_detail: string;
            start_time: string;
            broadcast: string;
            venue: string;
            attendance: number | null;
            periods: string[];
            away: components["schemas"]["BoxTeamBox"];
            home: components["schemas"]["BoxTeamBox"];
            plays: components["schemas"]["BoxPlay"][];
        };
        GameLogEntry: {
            game_date: string;
            matchup: string;
            min: number;
            usg: number;
            fgm: number;
            fga: number;
            ftm: number;
            fta: number;
            fg3m: number;
            fg3a: number;
            /** @default 0 */
            pts: number;
            /** @default 0 */
            reb: number;
            /** @default 0 */
            ast: number;
            /** @default 0 */
            stl: number;
            /** @default 0 */
            blk: number;
            /** @default 0 */
            tov: number;
        };
        /** @description Who owned him on the night of the game, same fields as the box score. */
        GameLogFantasy: {
            fantasy_team: string | null;
            fantasy_team_name: string | null;
            lineup_slot: string | null;
            started: boolean | null;
        };
        GameLogResponse: {
            player_id: number;
            player_name: string;
            season: string;
            window_days: number;
            window_start: string;
            season_gp: number;
            season_mpg: number;
            season_usg: number;
            season_pct: {
                [key: string]: number;
            };
            baseline_pct: {
                [key: string]: number;
            };
            league_pct: {
                [key: string]: number;
            };
            league_usg: number | null;
            baseline_seasons: number;
            games: components["schemas"]["GameLogEntry"][];
        };
        /** @description The betting lines before tip-off. Either is None when the sportsbook has none. */
        GameOdds: {
            home_spread: number | null;
            total: number | null;
        };
        HTTPValidationError: {
            detail?: components["schemas"]["ValidationError"][];
        };
        HeatmapData: {
            live?: components["schemas"]["LiveBlock"];
            teams: components["schemas"]["Team"][];
            categories: string[];
            data: number[][];
            normalized_data: number[][];
            ranks_data: number[][];
            data_date: string | null;
            date_range_start: string | null;
            date_range_end: string | null;
            actual_start_date: string | null;
            actual_end_date: string | null;
            gp_tonight?: number[];
        };
        /**
         * @description A player's injury badge for one day: from the NBA report when his team
         *     has submitted it for that day's game, else from ESPN's status.
         */
        InjuryBadge: {
            player: string;
            team: string;
            team_name: string | null;
            status: string;
            /** @enum {string} */
            source: "report" | "espn";
            /** @default  */
            injury: string;
            matchup: string | null;
            game_time_utc: string | null;
            report_time: string | null;
            reason: ("no_game" | "not_submitted" | "no_report") | null;
            return_date: string | null;
        };
        InjuryBadgesResponse: {
            date: string;
            badges: components["schemas"]["InjuryBadge"][];
        };
        InjuryInfo: {
            status: string;
            /**
             * @default report
             * @enum {string}
             */
            source: "report" | "espn";
        };
        InjuryNotification: {
            /** @enum {string} */
            type: "status_change" | "added" | "removed";
            player: string;
            team: string;
            old_status: string | null;
            new_status: string | null;
            timestamp: string;
        };
        InjuryRecord: {
            game: string;
            team: string;
            player: string;
            status: string;
            injury: string;
            last_update: string;
            game_time_utc: string | null;
            game_date: string | null;
        };
        InjuryStatus: {
            last_report_time: string | null;
            version: string;
        };
        /** @description Per-game averages from the prior NBA season. Percentages are 0–1. */
        LastYearStats: {
            gp: number;
            fg_pct: number;
            ft_pct: number;
            /** @default 0 */
            fgm: number;
            /** @default 0 */
            fga: number;
            /** @default 0 */
            ftm: number;
            /** @default 0 */
            fta: number;
            ppg: number;
            rpg: number;
            apg: number;
            spg: number;
            bpg: number;
            three_pm: number;
        };
        LatestMoves: {
            teams: components["schemas"]["ActivityTeam"][];
            moves: components["schemas"]["ActivityMove"][];
        };
        /**
         * @description The nightly's newest ledger row: which night it last handled and how
         *     ('processed', 'no_games', ...).
         */
        LatestRun: {
            game_date: string;
            status: string;
        };
        LeagueActivity: {
            season_id: number;
            season_over: boolean;
            latest_date: string | null;
            categories: string[];
            teams: components["schemas"]["ActivityTeam"][];
            moves: components["schemas"]["ActivityMove"][];
            trades: components["schemas"]["Trade"][];
            released: components["schemas"]["ReleasedPlayer"][];
            /** @default [] */
            pending_trades: components["schemas"]["PendingTrade"][];
            /** @default [] */
            current_pickups: components["schemas"]["PlayerStint"][];
            /** @default [] */
            pickups: components["schemas"]["Pickup"][];
            /** Format: date-time */
            last_updated: string;
        };
        LeagueRankings: {
            live?: components["schemas"]["LiveBlock"];
            averages_rankings: components["schemas"]["RankingStats"][];
            totals_rankings: components["schemas"]["RankingStats"][];
            categories: string[];
            /** Format: date-time */
            last_updated: string;
            data_date: string | null;
            date_range_start: string | null;
            date_range_end: string | null;
            actual_start_date: string | null;
            actual_end_date: string | null;
            league_team_count: number | null;
        };
        LeagueShotsData: {
            shots: components["schemas"]["TeamShotStats"][];
            /** Format: date-time */
            last_updated: string;
            data_date: string | null;
        };
        LeagueSummary: {
            live?: components["schemas"]["LiveBlock"];
            total_teams: number;
            total_games_played: number;
            nba_avg_pace: number | null;
            nba_game_days_left: number | null;
            nba_game_days_elapsed: number | null;
            category_leaders: {
                [key: string]: components["schemas"]["RankingStats"];
            };
            league_averages: components["schemas"]["AverageStats"];
            /** Format: date-time */
            last_updated: string;
            data_date: string | null;
            season_start: string | null;
            trade_deadline: string | null;
            espn_updated_at: string | null;
            league_averages_official?: components["schemas"]["AverageStats"];
        };
        /** @description Current lineup slot (PG, UTIL, BE, IR, ...) of every rostered player, by player id. */
        LineupSlots: {
            slots: {
                [key: string]: string;
            };
        };
        LiveBlock: {
            active: boolean;
            period: number | null;
            slate_date: string | null;
            as_of: string | null;
            /** @default 0 */
            games_total: number;
            /** @default 0 */
            games_live: number;
            /** @default 0 */
            games_final: number;
            official_updated_at: string | null;
        };
        MinigameLeaderboardResponse: {
            rows: components["schemas"]["MinigameLeaderboardRow"][];
        };
        MinigameLeaderboardRow: {
            rank: number;
            displayName: string;
            bestStreak: number;
            hintsUsed: number | null;
        };
        MinigamePlayer: {
            id: string;
            displayName: string;
            team: string;
            teamAbbr: string;
            conference: string;
            division: string;
            position: string;
            photoUrl: string | null;
            height: string | null;
            nationality: string | null;
            age: number | null;
            jerseyNumber: string | null;
        };
        /**
         * @description Every NBA player. Describes the payload in the OpenAPI schema only: the
         *     route sends the catalog's own dicts.
         */
        MinigamePlayerBundle: {
            seasonLabel: string;
            source: string;
            updatedAt: string;
            players: components["schemas"]["MinigamePlayer"][];
        };
        MinutesMoverItem: {
            player_id: number;
            player_name: string;
            pro_team: string;
            position: string;
            fantasy_status: string;
            games_last_15d: number;
            season_mpg: number;
            l5_mpg: number;
            delta_mpg: number;
            season_gp: number;
            window_gp: number;
            low_sample: boolean;
        };
        MinutesResponse: {
            items: components["schemas"]["MinutesMoverItem"][];
            window_days: number;
            last_updated: string;
            min_season_gp: number;
            min_window_gp: number;
        };
        NbaPlayerBio: {
            id: string;
            display_name: string;
            team: string;
            team_abbr: string;
            conference: string;
            division: string;
            position: string;
            photo_url: string | null;
            height: string | null;
            nationality: string | null;
            age: number | null;
            jersey_number: string | null;
        };
        NbaPlayerStatsResponse: {
            player_id: number;
            totals: components["schemas"]["PlayerStats"];
            averages: components["schemas"]["PlayerStats"];
            /** @default true */
            has_data: boolean;
            actual_start: string | null;
            actual_end: string | null;
        };
        NbaSeasonWindow: {
            start: string;
            end: string;
        };
        NbaTeamInfo: {
            team_id: string;
            abbreviation: string;
            team_name: string;
        };
        NbaTeamOption: {
            abbr: string;
            label: string;
        };
        NbaTeamOptions: {
            teams: components["schemas"]["NbaTeamOption"][];
        };
        /** @description An NBA team's current or next game. */
        NextGame: {
            game_id: string;
            /** Format: date */
            date: string;
            start_time: string | null;
            opponent_abbreviation: string;
            is_home: boolean;
        };
        NextGames: {
            teams: {
                [key: string]: components["schemas"]["NextGame"];
            };
        };
        NightSurprises: {
            latest_run: components["schemas"]["LatestRun"] | null;
            game_date: string;
            games: number;
            players_played: number;
            players_scored: number;
            players_with_estimate: number;
            thresholds: components["schemas"]["SurpriseThresholds"];
            good: components["schemas"]["SurpriseRow"][];
            bad: components["schemas"]["SurpriseRow"][];
            computed_at: string;
        };
        NightlyRun: {
            /** Format: date */
            game_date: string;
            rows: number;
            /** @default  */
            status: string;
        };
        /**
         * @description The team that received fewer players in an uneven trade, and the free agent
         *     it picked up without a drop shortly after. Linked by timing alone, so the UI
         *     leaves it out of trade totals unless the viewer opts in.
         */
        OpenRosterSpot: {
            team_id: number;
            /** Format: date */
            added_on: string;
            stint: components["schemas"]["PlayerStint"];
        };
        PaginatedPlayers: {
            players: components["schemas"]["Player"][];
            total_count: number;
            page: number;
            limit: number;
            has_more: boolean;
            actual_start: string | null;
            actual_end: string | null;
            /** @default [] */
            categories: string[];
            /** @default [] */
            reverse_categories: string[];
        };
        /**
         * @description A trade both teams accepted that is waiting out the league's review
         *     period. Nothing has moved yet, so it carries no stints or values; once
         *     it processes it leaves this list and shows up in ``trades``.
         */
        PendingTrade: {
            id: string;
            proposed_by: number | null;
            proposed_at: string | null;
            accepted_at: string | null;
            processes_at: string | null;
            sides: components["schemas"]["PendingTradeSide"][];
            /** @default 0 */
            approvals: number;
            /** @default 0 */
            vetoes: number;
        };
        PendingTradeSide: {
            team_id: number;
            received: components["schemas"]["ActivityPlayer"][];
        };
        /**
         * @description A range of nights, one row per player-night at least ``min_score`` from
         *     0; the page filters with the same score sliders as a single night,
         *     starting from ``thresholds``.
         */
        PeriodSurprises: {
            start: string;
            end: string;
            nights: number;
            games: number;
            players_played: number;
            players_scored: number;
            players_with_estimate: number;
            min_score: number;
            thresholds: components["schemas"]["SurpriseThresholds"];
            good: components["schemas"]["SurpriseRow"][];
            bad: components["schemas"]["SurpriseRow"][];
            computed_at: string;
        };
        /** @description Where a released player went next: the next fantasy team that rostered him. */
        PickedUpAfter: {
            team_id: number;
            /** Format: date */
            date: string;
            games_played: number;
        };
        /**
         * @description One free-agent add or waiver claim, and how he did for that team until it
         *     traded or released him (or to date).
         */
        Pickup: {
            player_id: number;
            name: string;
            /** @enum {string} */
            kind: "add" | "waiver";
            team_id: number;
            from_team_id: number | null;
            now_team_id: number | null;
            /** Format: date */
            start: string;
            /** Format: date */
            end: string;
            /** @enum {string} */
            exit: "traded" | "released" | "on_roster" | "season_end";
            games_played: number;
            totals: {
                [key: string]: number;
            };
            rank: number | null;
            z: number | null;
        };
        Player: {
            player_name: string;
            pro_team: string;
            positions: string[];
            stats: components["schemas"]["PlayerStats"];
            team_id: number;
            status: string;
            player_id: number | null;
            /** @default false */
            injured: boolean;
            fantasy_team_name: string | null;
            season_rating: number | null;
            last7_rating: number | null;
            last15_rating: number | null;
            last30_rating: number | null;
            waiver_clears_at: string | null;
            /** @default true */
            has_data: boolean;
        };
        /**
         * @description Filter for GET /api/players/ by roster status (ESPN's status field).
         * @enum {string}
         */
        PlayerAvailability: "all" | "free_agents" | "waivers";
        PlayerGameLogGame: {
            game_id: string;
            season: string;
            /** Format: date */
            game_date: string;
            opponent: string;
            is_home: boolean;
            team_pts: number | null;
            opp_pts: number | null;
            minutes: number;
            usg: number | null;
            pts: number;
            reb: number;
            ast: number;
            stl: number;
            blk: number;
            tov: number;
            fg3m: number;
            fg3a: number;
            fgm: number;
            fga: number;
            ftm: number;
            fta: number;
            plus_minus: number;
            fantasy: components["schemas"]["GameLogFantasy"] | null;
            /** @default {} */
            stats: {
                [key: string]: number;
            };
        };
        PlayerGameLogResponse: {
            player_id: number;
            current_season: string;
            games: components["schemas"]["PlayerGameLogGame"][];
            /** @default [] */
            categories: string[];
            /** @default [] */
            reverse_categories: string[];
        };
        /**
         * @description One executed move that involved the player. Lineup changes are left out.
         *
         *     team_id is the team that got him (draft, add, waiver, trade) or released
         *     him (drop); from_team_id is the team that traded him away.
         */
        PlayerHistoryMove: {
            id: string;
            /** @enum {string} */
            kind: "draft" | "add" | "waiver" | "drop" | "trade";
            /** Format: date-time */
            at: string;
            team_id: number;
            from_team_id: number | null;
            pick: number | null;
            round: number | null;
            /** @default [] */
            swapped: components["schemas"]["ActivityPlayer"][];
            /** @default false */
            in_trade: boolean;
            /** @default [] */
            trade_sides: components["schemas"]["app__models__activity_models__TeamPlayers"][];
            /** @default [] */
            trade_drops: components["schemas"]["app__models__activity_models__TeamPlayers"][];
        };
        /** @description A stretch on one fantasy roster; end is None while he is still there. */
        PlayerHistoryStint: {
            team_id: number;
            /** Format: date-time */
            start: string;
            end: string | null;
        };
        PlayerLeagueHistory: {
            season_id: number;
            player_id: number;
            teams: components["schemas"]["ActivityTeam"][];
            moves: components["schemas"]["PlayerHistoryMove"][];
            stints: components["schemas"]["PlayerHistoryStint"][];
            /** @default [] */
            categories: string[];
            /** @default [] */
            stint_stats: components["schemas"]["PlayerStintStats"][];
            /** @default true */
            stint_stats_ready: boolean;
            /** Format: date-time */
            last_updated: string;
        };
        PlayerMatchupResponse: {
            player_name: string;
            pro_team: string;
            opponent: string;
            is_home: boolean;
            pace: number;
            league_avg_pace: number;
            positions: string[];
            def_ranks: components["schemas"]["DefRanks"];
            def_values: components["schemas"]["DefValues"];
            league_avg_def_values: components["schemas"]["DefValues"];
            projection: components["schemas"]["Projection"] | null;
            game_date: string | null;
            /** @default true */
            on_depth_chart: boolean;
            injury_status: string | null;
            injury_source: ("report" | "espn") | null;
            injury_return: string | null;
        };
        PlayerNextGameProjection: {
            player_name: string;
            team: string;
            game_date: string | null;
            opponent: string | null;
            /** @default true */
            is_home: boolean;
            /** @default true */
            scheduled: boolean;
            default_minutes: number;
            base_minutes: number | null;
            /** @default false */
            counted_out: boolean;
            /** @default [] */
            out_teammates: string[];
            /** @default [] */
            out_unseen: string[];
            /** @default true */
            out_known: boolean;
            /** @enum {string} */
            status: "green" | "amber" | "red";
            /** @default  */
            reason: string;
            stats: components["schemas"]["ProjectionStats"] | null;
        };
        PlayerSeasonHistoryResponse: {
            player_id: number;
            seasons: components["schemas"]["PlayerSeasonLine"][];
        };
        /** @description One completed regular season, per-game averages (from ESPN). */
        PlayerSeasonLine: {
            season: number;
            season_label: string;
            /** @default [] */
            teams: string[];
            /** @default 0 */
            gp: number;
            /** @default 0 */
            gs: number;
            minutes: number | null;
            fgm: number | null;
            fga: number | null;
            fg_percentage: number | null;
            ftm: number | null;
            fta: number | null;
            ft_percentage: number | null;
            three_pm: number | null;
            three_pa: number | null;
            reb: number | null;
            ast: number | null;
            stl: number | null;
            blk: number | null;
            to: number | null;
            pts: number | null;
        };
        PlayerStats: {
            pts: number;
            reb: number;
            ast: number;
            stl: number;
            blk: number;
            fgm: number;
            fga: number;
            ftm: number;
            fta: number;
            fg_percentage: number;
            ft_percentage: number;
            three_pm: number;
            minutes: number;
            gp: number;
            usg_pct: number | null;
            stats: {
                [key: string]: number;
            } | null;
        };
        /**
         * @description A player's time on one fantasy roster. Stats are raw totals keyed by
         *     category code (PTS, REB, FGM, FGA, ...) over the days he was on that roster;
         *     team_games counts his NBA team's games in the stint, so a gap between it and
         *     games_played is missed games (injury, rest, DNP).
         */
        PlayerStint: {
            player_id: number;
            name: string;
            team_id: number;
            /** Format: date */
            start: string;
            /** Format: date */
            end: string;
            days: number;
            games_played: number;
            team_games: number;
            totals: {
                [key: string]: number;
            };
            /** @enum {string} */
            exit: "traded" | "released" | "on_roster" | "season_end";
            exit_trade_id: string | null;
            picked_up_after: components["schemas"]["PickedUpAfter"] | null;
            value: components["schemas"]["StintValue"] | null;
        };
        /** @description One fantasy-team stretch and how his games split by the locked lineup slot. */
        PlayerStintStats: {
            team_id: number;
            /** Format: date */
            start: string;
            /** Format: date */
            end: string;
            current: boolean;
            games_played: number;
            totals: {
                [key: string]: number;
            };
            started: components["schemas"]["StintRoleLine"];
            bench: components["schemas"]["StintRoleLine"];
            ir: components["schemas"]["StintRoleLine"] | null;
            /** @default 0 */
            unsplit_games: number;
            usg: number | null;
            /** @default 0 */
            usage_games: number;
            z: number | null;
        };
        PlayerStoreState: {
            player_id: number;
            player_name: string;
            team_abbr: string;
            position: string;
            last_game_date: string | null;
            games_count: number;
            eligible: boolean;
            features: {
                [key: string]: number | null;
            };
        };
        PlayerStoreSummary: {
            player_id: number;
            player_name: string;
            team_abbr: string;
            games_count: number;
            eligible: boolean;
        };
        PlayersListResponse: {
            players: components["schemas"]["PlayerStoreSummary"][];
        };
        PredictProjectionRequest: {
            player_name: string;
            opponent: string;
            is_home: boolean;
            minutes: number;
            team?: string | null;
            /** @default [] */
            out_teammates: string[];
        };
        PredictProjectionResponse: {
            stats: components["schemas"]["ProjectionStats"];
        };
        Projection: {
            default_minutes: number;
            base_minutes: number | null;
            /** @default false */
            significant: boolean;
            /** @default false */
            counted_out: boolean;
            /** @default [] */
            out_teammates: string[];
            /** @default [] */
            out_unseen: string[];
            /** @default true */
            out_known: boolean;
            /** @enum {string} */
            status: "green" | "amber" | "red";
            /** @default  */
            reason: string;
            stats: components["schemas"]["ProjectionStats"] | null;
        };
        ProjectionStats: {
            pts: number;
            reb: number;
            ast: number;
            three_pm: number;
            stl: number;
            blk: number;
            fgm: number;
            fga: number;
            fg_pct: number;
            ftm: number;
            fta: number;
            ft_pct: number;
        };
        /** @description What a provider offers, so the frontend never hardcodes the capability matrix. */
        ProviderMeta: {
            key: string;
            label: string;
            /** @default false */
            has_adp: boolean;
            /** @default false */
            has_rankings: boolean;
            fetched_at: string | null;
            source_url: string | null;
            /** @default 0 */
            player_count: number;
            /** @default false */
            stale: boolean;
        };
        QualifyRequest: {
            bestStreak: number;
            hintsUsed?: number | null;
        };
        QualifyResponse: {
            qualifies: boolean;
        };
        /**
         * @description While tonight is live (``live.active``) the moves are tonight's,
         *     against this morning's official standings; otherwise between the two
         *     latest stored periods.
         */
        RankChanges: {
            live?: components["schemas"]["LiveBlock"];
            previous_period: number | null;
            latest_period: number | null;
            /** @default [] */
            teams: components["schemas"]["TeamRankChange"][];
        };
        RankMover: {
            team_id: number;
            team_name: string;
            category: string;
            delta: number;
        };
        RankingStats: {
            team: components["schemas"]["Team"];
            fg_percentage: number;
            ft_percentage: number;
            three_pm: number;
            ast: number;
            reb: number;
            stl: number;
            blk: number;
            pts: number;
            gp: number;
            total_points: number;
            rank: number | null;
            category_ranks: {
                [key: string]: number;
            } | null;
            stats: {
                [key: string]: number;
            } | null;
        };
        RankingsOverTimeResponse: {
            live?: components["schemas"]["LiveBlock"];
            data: components["schemas"]["TeamTimeSeriesPoint"][];
            /** @default [] */
            categories: string[];
            /** @default [] */
            reverse_categories: string[];
            live_points?: components["schemas"]["TeamTimeSeriesPoint"][];
        };
        /** @description The daily recap's night (GET /league/recap-night). */
        RecapNight: {
            night: components["schemas"]["NightlyRun"] | null;
            newest: components["schemas"]["NightlyRun"] | null;
        };
        RegressionPlayerGroup: {
            player_id: number;
            player_name: string;
            pro_team: string;
            position: string;
            fantasy_status: string;
            games_last_15d: number;
            stats: components["schemas"]["RegressionStatItem"][];
        };
        RegressionResponse: {
            items: components["schemas"]["RegressionPlayerGroup"][];
            window_days: number;
            baseline_seasons: number;
            /** @enum {string} */
            mode: "season" | "form";
            last_updated: string;
            min_season_attempts: {
                [key: string]: number;
            };
            min_window_attempts: number;
            min_baseline_attempts: number;
            /** @default 1.5 */
            normal_range_sigma: number;
            /** @default false */
            shot_layer: boolean;
        };
        /**
         * @description Field meanings shift with the request's mode — the shape is shared so one
         *     table can render both. mode=season: current_pct is season-to-date, baseline_pct
         *     is prior seasons only, attempts_per_game is season volume, drift_score is the
         *     volume-weighted drift. mode=form: current_pct is the window only, baseline_pct
         *     excludes the window, attempts_per_game is window volume, drift_score is |z|.
         */
        RegressionStatItem: {
            /** @enum {string} */
            stat: "3P%" | "FT%" | "FG%";
            current_pct: number;
            baseline_pct: number;
            dev: number;
            attempts_per_game: number;
            drift_score: number;
            window_pct: number | null;
            /** @default 0 */
            window_attempts: number;
            z: number | null;
            made: number | null;
            attempts: number | null;
            sigma: number | null;
            /** @default false */
            baseline_adjusted: boolean;
            baseline_plain_pct: number | null;
            shot_making: number | null;
            shot_making_sigma: number | null;
            xefg_change: number | null;
        };
        /**
         * @description A player one team released and another later picked up. The stint is the
         *     new team's, ending at that team's own release (or the season end).
         */
        ReleasedPlayer: {
            player_id: number;
            name: string;
            released_by: number;
            /** Format: date */
            released_on: string;
            games_before_release: number;
            stint: components["schemas"]["PlayerStint"];
        };
        RosterDay: {
            live?: components["schemas"]["LiveBlock"];
            team_id: number;
            /** Format: date */
            date: string;
            scoring_period_id: number;
            is_today: boolean;
            has_games: boolean;
            lock_at: string | null;
            /** Format: date */
            first_date: string;
            /** Format: date */
            last_date: string;
            players: components["schemas"]["RosterDayPlayer"][];
            moves: components["schemas"]["RosterDayMove"][];
        };
        /**
         * @description The player's NBA game that day, from the site scoreboard. Final games
         *     are always sent; scheduled and live ones only with LIVE_STANDINGS_ENABLED
         *     on. Scores are his team's and the opponent's.
         */
        RosterDayGame: {
            /** @enum {string} */
            status: "scheduled" | "live" | "final";
            /** @default  */
            detail: string;
            start_time: string | null;
            team_score: number | null;
            opp_score: number | null;
            won: boolean | null;
        };
        RosterDayMove: {
            id: string;
            /** @enum {string} */
            kind: "free_agent" | "waiver" | "trade";
            /** Format: date-time */
            at: string;
            added: components["schemas"]["RosterDayMovePlayer"][];
            dropped: components["schemas"]["RosterDayMovePlayer"][];
            /** @default false */
            after_lock: boolean;
        };
        RosterDayMovePlayer: {
            player_id: number;
            name: string;
            /** @default false */
            on_roster: boolean;
        };
        RosterDayPlayer: {
            player_id: number;
            player_name: string;
            positions: string[];
            pro_team: string;
            lineup_slot: string;
            opponent: string | null;
            /** @enum {string} */
            status: "played" | "dnp" | "scheduled" | "no_game" | "live";
            stats: components["schemas"]["RosterDayStats"] | null;
            /** @default false */
            added: boolean;
            /** @default false */
            dropped: boolean;
            game?: components["schemas"]["RosterDayGame"];
            game_id?: string;
            is_home?: boolean;
            usg?: number;
            /** @constant */
            on_court?: true;
        };
        RosterDayStats: {
            /** @default 0 */
            minutes: number;
            /** @default 0 */
            fgm: number;
            /** @default 0 */
            fga: number;
            /** @default 0 */
            ftm: number;
            /** @default 0 */
            fta: number;
            /** @default 0 */
            three_pm: number;
            /** @default 0 */
            reb: number;
            /** @default 0 */
            ast: number;
            /** @default 0 */
            stl: number;
            /** @default 0 */
            blk: number;
            /** @default 0 */
            pts: number;
            /** @default 0 */
            to: number;
        };
        RosterNight: {
            /** Format: date */
            date: string;
            play: number;
            b2b: number;
        };
        /**
         * @description Past nights only: today's and later counts follow from the current roster
         *     and the schedule. A night whose rosters are not in memory is left out.
         */
        RosterNights: {
            team_id: number;
            nights: components["schemas"]["RosterNight"][];
            /** @default false */
            loading: boolean;
        };
        ScheduleCalendarDay: {
            date: string;
            slate_size: number;
            high_volume: boolean;
        };
        ScheduleGame: {
            game_id: string;
            date: string;
            opponent_id: number;
            opponent: string;
            opponent_abbreviation: string;
            is_home: boolean;
            rest_days: number | null;
            slate_size: number;
            high_volume: boolean;
        };
        ScheduleResponse: {
            season: string;
            high_volume_threshold: number;
            calendar_days: components["schemas"]["ScheduleCalendarDay"][];
            teams: components["schemas"]["ScheduleTeam"][];
            published_games_min: number;
            published_games_max: number;
        };
        ScheduleTeam: {
            team_id: number;
            abbreviation: string;
            team_name: string;
            games: components["schemas"]["ScheduleGame"][];
            monthly_games: {
                [key: string]: number;
            };
            total_games: number;
            b2b_count: number;
            high_volume_games: number;
            avg_rest_days: number | null;
        };
        /** @description One Baseline choice for one stat. */
        ShootingBaselineLine: {
            baseline_seasons: number;
            pct: number | null;
            plain_pct: number | null;
            /** @default false */
            adjusted: boolean;
            /** @default 0 */
            attempts: number;
            /** @default false */
            enough: boolean;
            sigma: number | null;
            normal_low: number | null;
            normal_high: number | null;
        };
        ShootingBreakdownResponse: {
            player_id: number;
            player_name: string;
            season: string;
            as_of: string;
            games: number;
            normal_range_sigma: number;
            stats: components["schemas"]["ShootingStatLine"][];
            shots: components["schemas"]["ShotLayer"] | null;
            /** @default season */
            time_period: string;
            period_start: string | null;
            period_end: string | null;
        };
        ShootingStatLine: {
            /** @enum {string} */
            stat: "FG%" | "FT%" | "3P%";
            made: number;
            attempts: number;
            pct: number | null;
            attempts_per_game: number;
            min_attempts: number;
            baselines: components["schemas"]["ShootingBaselineLine"][];
        };
        ShotChartStats: {
            team: components["schemas"]["Team"];
            fgm: number;
            fga: number;
            fg_percentage: number;
            ftm: number;
            fta: number;
            ft_percentage: number;
            gp: number;
        };
        /** @description ESPN play-by-play part. Index 0 = last season, 1 = this season. */
        ShotLayer: {
            seasons: string[];
            games: number[];
            zones: components["schemas"]["ShotZoneLine"][];
            threes: components["schemas"]["ShotTypeLine"][];
            quality: components["schemas"]["ShotQualityLine"][];
            fg_last: number | null;
            fg_now: number | null;
            mix_effect: number | null;
            points: number[][];
        };
        ShotQualityLine: {
            season: string;
            attempts: number;
            efg: number | null;
            xefg: number | null;
            shot_making: number | null;
            shot_making_sigma: number | null;
        };
        ShotTypeLine: {
            kind: string;
            made: number[];
            attempts: number[];
            league_pct: number | null;
        };
        ShotZoneLine: {
            /** @enum {string} */
            key: "rim" | "smr" | "lmr" | "c3" | "ab3";
            made: number[];
            attempts: number[];
            league_pct: number | null;
            types: components["schemas"]["ShotTypeLine"][];
        };
        /**
         * @description One provider's take on a player.
         *
         *     `rank` is derived by us from `adp`; `ranking` is the provider's own published list.
         */
        SiteAdp: {
            adp: number | null;
            rank: number | null;
            ranking: number | null;
        };
        /** @description One non-DNP line of the slate. */
        SlateLine: {
            fantasy_team: string | null;
            fantasy_team_name: string | null;
            lineup_slot: string | null;
            started: boolean | null;
            player_id: string;
            name: string;
            position: string;
            team_abbr: string;
            team_logo: string;
            opponent_abbr: string;
            is_home: boolean;
            game_id: string;
            /** @enum {string} */
            game_status: "scheduled" | "live" | "final";
            on_court: boolean;
            min: string;
            played_seconds?: number;
            pts: string;
            reb: string;
            ast: string;
            stl: string;
            blk: string;
            tov: string;
            fg: string;
            fg3: string;
            ft: string;
            usg: string;
            oreb: string;
            dreb: string;
            pf: string;
            plus_minus: string;
            stats: {
                [key: string]: number;
            };
        };
        SlateValues: {
            date: string;
            complete: boolean;
            games_counted: number;
            categories: string[];
            reverse_categories: string[];
            players: components["schemas"]["SlateLine"][];
            fantasy_players: {
                [key: string]: components["schemas"]["FantasyNightContext"];
            };
        };
        SlotUsage: {
            games_used: number;
            cap: number;
            remaining: number;
        };
        /** @enum {string} */
        SortOrder: "asc" | "desc";
        /** @enum {string} */
        StatTimePeriod: "season" | "last_night" | "last_7" | "last_15" | "last_30" | "custom";
        /** @description Games in one role (started, bench, IR) during a stretch, raw totals. */
        StintRoleLine: {
            /** @default 0 */
            gp: number;
            /** @default {} */
            totals: {
                [key: string]: number;
            };
            usg: number | null;
            /** @default 0 */
            usage_games: number;
            z: number | null;
        };
        /**
         * @description How a stint's per-game line ranks against the league's player pool over
         *     the same scoring periods, scored the way Player Rankings scores (z-scores,
         *     top-300 reference pool, percentages weighted by attempts).
         */
        StintValue: {
            rank: number;
            of: number;
            z: number;
            cat_z: {
                [key: string]: number;
            };
            cat_rank: {
                [key: string]: number;
            };
        };
        SubmitLeaderboardRequest: {
            displayName: string;
            bestStreak: number;
            hintsUsed?: number | null;
        };
        SurpriseReason: {
            stat: string;
            value: number | null;
            avg: number | null;
            z: number;
        };
        SurpriseRow: {
            game_date: string;
            player_id: number;
            player_name: string;
            team_abbr: string;
            opponent_abbr: string;
            is_home: boolean;
            minutes: number;
            pts: number;
            reb: number;
            ast: number;
            fg3m: number;
            stl: number;
            blk: number;
            fgm: number;
            fga: number;
            ftm: number;
            fta: number;
            score: number;
            metric_z: number | null;
            metric_err: number | null;
            has_estimate: boolean;
            verdict: string;
            reasons: components["schemas"]["SurpriseReason"][];
            fantasy_team_id: number | null;
            fantasy_team: string | null;
            fantasy_team_name: string | null;
            lineup_slot: string | null;
            started: boolean | null;
        };
        SurpriseThresholds: {
            good: number;
            bad: number;
        };
        Team: {
            team_id: number;
            team_name: string;
            abbrev: string | null;
        };
        TeamAverageStats: {
            fg_percentage: number;
            ft_percentage: number;
            three_pm: number;
            ast: number;
            reb: number;
            stl: number;
            blk: number;
            pts: number;
            gp: number;
            stats: {
                [key: string]: number;
            } | null;
            team: components["schemas"]["Team"];
        };
        TeamB2bRestPlayer: {
            player_id: string;
            player_name: string;
            sat_once: number;
            participated: number;
            injury_status: string | null;
            injury_source: ("report" | "espn") | null;
            /** @default  */
            detail: string;
            /** @default [] */
            b2b_pattern: boolean[];
            /** @default [] */
            b2b_team_indices: number[];
            /** @default [] */
            b2b_sets: components["schemas"]["B2bSetSummary"][];
        };
        TeamB2bRestResponse: {
            team_id: number;
            season: string;
            team_b2b_count: number;
            next_b2b_in_days: number | null;
            players: components["schemas"]["TeamB2bRestPlayer"][];
        };
        TeamDepthChart: {
            team_id: string;
            team_name: string;
            team_abbreviation: string;
            team_logo: string;
            record: string;
            positions: components["schemas"]["DepthChartPosition"][];
        };
        TeamDetail: {
            live?: components["schemas"]["LiveBlock"];
            team: components["schemas"]["Team"];
            espn_url: string;
            players: components["schemas"]["TeamRosterPlayer"][] | null;
            shot_chart: components["schemas"]["ShotChartStats"];
            raw_averages: components["schemas"]["TeamAverageStats"];
            ranking_stats: components["schemas"]["RankingStats"];
            category_ranks: {
                [key: string]: number;
            };
            slot_usage: {
                [key: string]: components["schemas"]["SlotUsage"];
            };
            data_date: string | null;
            actual_start: string | null;
            actual_end: string | null;
            tonight?: components["schemas"]["TeamTonight"];
        };
        TeamGameResult: {
            game_id: string;
            date: string;
            is_home: boolean;
            opponent_id: number;
            opponent_abbreviation: string;
            team_score: number;
            opponent_score: number;
            won: boolean;
        };
        TeamMinutesPlayer: {
            player_name: string;
            projection: components["schemas"]["Projection"];
        };
        TeamMinutesRequest: {
            team: string;
            /** @default [] */
            out: string[];
            game_date?: string | null;
        };
        TeamPrediction: {
            team_id: number;
            team_name: string;
            /** Format: date */
            as_of_date: string;
            projected_total_gp: number;
            estimated_final_fg_pct: number;
            estimated_final_ft_pct: number;
            estimated_final_three_pm: number;
            estimated_final_reb: number;
            estimated_final_ast: number;
            estimated_final_stl: number;
            estimated_final_blk: number;
            estimated_final_pts: number;
            variance_fg_pct: number;
            variance_ft_pct: number;
            variance_three_pm: number;
            variance_reb: number;
            variance_ast: number;
            variance_stl: number;
            variance_blk: number;
            variance_pts: number;
            nba_avg_pace: number;
        };
        /**
         * @description One team's move between the two latest stored scoring periods.
         *     rank_delta > 0 means it climbed that many places; the category and total
         *     deltas are roto points (higher is better); gp_delta is the games its
         *     players played in the latest period. stat_deltas (totals mode only) is
         *     how much of each counting stat the team added, in the stat's own units
         *     (e.g. PTS +118); ratio categories such as FG% are left out.
         */
        TeamRankChange: {
            team_id: number;
            team_name: string;
            rank_delta: number | null;
            total_delta: number | null;
            gp_delta: number | null;
            /** @default {} */
            categories: {
                [key: string]: number;
            };
            /** @default {} */
            stat_deltas: {
                [key: string]: number;
            };
        };
        TeamRankProbability: {
            team_id: number;
            team_name: string;
            rank: number;
            prob: number;
        };
        TeamRanking: {
            team_id: number;
            team_name: string;
            rank: number;
            total_expected_pts: number;
            expected_pts_fg_pct: number;
            expected_pts_ft_pct: number;
            expected_pts_three_pm: number;
            expected_pts_reb: number;
            expected_pts_ast: number;
            expected_pts_stl: number;
            expected_pts_blk: number;
            expected_pts_pts: number;
            projected_total_gp: number;
        };
        /**
         * @description Counts over the team's rostered players who have a game tonight; the
         *     five add up to exactly games_tonight.
         */
        TeamRosterHealth: {
            team_id: number;
            team_name: string;
            games_tonight: number;
            available_tonight: number;
            probable: number;
            questionable: number;
            doubtful: number;
            out: number;
        };
        /**
         * @description A Player as listed on a fantasy team's roster (team detail), with the
         *     slot they currently occupy in that team's lineup. Kept off Player so the
         *     ~1000-row /players payload doesn't carry a field that is always null there.
         */
        TeamRosterPlayer: {
            player_name: string;
            pro_team: string;
            positions: string[];
            stats: components["schemas"]["PlayerStats"];
            team_id: number;
            status: string;
            player_id: number | null;
            /** @default false */
            injured: boolean;
            fantasy_team_name: string | null;
            season_rating: number | null;
            last7_rating: number | null;
            last15_rating: number | null;
            last30_rating: number | null;
            waiver_clears_at: string | null;
            /** @default true */
            has_data: boolean;
            lineup_slot: string | null;
        };
        TeamShotStats: {
            team: components["schemas"]["Team"];
            fgm: number;
            fga: number;
            fg_percentage: number;
            ftm: number;
            fta: number;
            ft_percentage: number;
            gp: number;
        };
        TeamStoreState: {
            team_id: number;
            team_abbr: string;
            own: {
                [key: string]: number | null;
            };
            allowed: {
                [key: string]: number | null;
            };
        };
        TeamSummary: {
            team_id: number;
            team_abbr: string;
        };
        TeamTimeSeriesPoint: {
            /** Format: date */
            date: string;
            team_id: number;
            team_name: string;
            rk_fg_pct: number | null;
            rk_ft_pct: number | null;
            rk_three_pm: number | null;
            rk_reb: number | null;
            rk_ast: number | null;
            rk_stl: number | null;
            rk_blk: number | null;
            rk_pts: number | null;
            rk_total: number | null;
            ranks: {
                [key: string]: number;
            } | null;
            gp: number | null;
            fg_pct: number | null;
            ft_pct: number | null;
            three_pm: number | null;
            reb: number | null;
            ast: number | null;
            stl: number | null;
            blk: number | null;
            pts: number | null;
            values: {
                [key: string]: number;
            } | null;
        };
        /**
         * @description What tonight changed for this team, against this morning's official
         *     standings. Sent only while the live overlay is applied.
         */
        TeamTonight: {
            /** @default 0 */
            gp: number;
            /** @default 0 */
            points: number;
            /** @default {} */
            slots: {
                [key: string]: number;
            };
            /** @default 0 */
            starters_live: number;
        };
        TeamsListResponse: {
            teams: components["schemas"]["TeamSummary"][];
        };
        TodayHub: {
            live?: components["schemas"]["LiveBlock"];
            slate_date: string | null;
            /** @default 0 */
            games_count: number;
            /** @default [] */
            movers: components["schemas"]["RankMover"][];
            /** @default [] */
            roster_health: components["schemas"]["TeamRosterHealth"][];
            last_nightly: components["schemas"]["NightlyRun"] | null;
            tonight_movers?: components["schemas"]["RankMover"][];
        };
        Trade: {
            id: string;
            /** Format: date */
            date: string;
            accepted_at: string | null;
            sides: components["schemas"]["TradeSide"][];
            released_for_trade: components["schemas"]["ActivityPlayer"][];
            open_roster_spot: components["schemas"]["OpenRosterSpot"] | null;
        };
        TradeSide: {
            team_id: number;
            received: components["schemas"]["PlayerStint"][];
        };
        UsageResponse: {
            items: components["schemas"]["UsageRoleItem"][];
            window_days: number;
            last_updated: string;
            min_season_gp: number;
            min_window_gp: number;
        };
        UsageRoleItem: {
            player_id: number;
            player_name: string;
            pro_team: string;
            position: string;
            fantasy_status: string;
            games_last_15d: number;
            season_usg: number;
            l5_usg: number;
            delta_usg: number;
            season_mpg: number;
            l5_mpg: number;
            delta_mpg: number;
            season_gp: number;
            window_gp: number;
            role_badge: string | null;
        };
        ValidationError: {
            loc: (string | number)[];
            msg: string;
            type: string;
            input?: unknown;
            ctx?: Record<string, never>;
        };
        WhoAmICellFeedback: {
            /** @enum {string} */
            state: "correct" | "close" | "wrong";
            /** @enum {string} */
            dir?: "higher" | "lower";
        };
        WhoAmIDisplay: {
            team: string;
            conference: string;
            division: string;
            position: string;
            height: string;
            age: string;
            jerseyNumber: string;
            nationality: string;
        };
        WhoAmIFeedback: {
            team: components["schemas"]["WhoAmICellFeedback"];
            conference: components["schemas"]["WhoAmICellFeedback"];
            division: components["schemas"]["WhoAmICellFeedback"];
            position: components["schemas"]["WhoAmICellFeedback"];
            height: components["schemas"]["WhoAmICellFeedback"];
            age: components["schemas"]["WhoAmICellFeedback"];
            jerseyNumber: components["schemas"]["WhoAmICellFeedback"];
            nationality: components["schemas"]["WhoAmICellFeedback"];
        };
        WhoAmIGuessRequest: {
            secretPlayerId: string;
            guessPlayerId: string;
        };
        WhoAmIGuessRow: {
            guessedPlayerId: string;
            guessedName: string;
            display: components["schemas"]["WhoAmIDisplay"];
            feedback: components["schemas"]["WhoAmIFeedback"];
        };
        WithWithoutGame: {
            game_id: string;
            date: string;
            opp: string;
            home: boolean;
            result: string;
        };
        WithWithoutOut: {
            status: string;
            note: string;
        };
        WithWithoutOwner: {
            team_id: number;
            abbrev: string;
            name: string;
        };
        WithWithoutPlayer: {
            player_id: number;
            name: string;
            pos: string;
            two_way: boolean;
            approx: boolean;
            out_today: components["schemas"]["WithWithoutOut"] | null;
            owner: components["schemas"]["WithWithoutOwner"] | null;
            lines: (number[] | 0 | null)[];
        };
        WithWithoutTeam: {
            team_id: number;
            abbr: string;
            name: string;
            has_out_today: boolean;
        };
        WithWithoutTeamSeason: {
            team_id: number;
            abbr: string;
            name: string;
            season: string;
            categories: string[];
            reverse_categories: string[];
            line_fields: string[];
            games: components["schemas"]["WithWithoutGame"][];
            players: components["schemas"]["WithWithoutPlayer"][];
        };
        WithWithoutTeams: {
            teams: components["schemas"]["WithWithoutTeam"][];
        };
        app__models__activity_models__TeamPlayers: {
            team_id: number;
            players: components["schemas"]["ActivityPlayer"][];
        };
        app__models__team__TeamPlayers: {
            team_id: number;
            players: components["schemas"]["Player"][];
            /** Format: date-time */
            last_updated: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    get_rankings_api_rankings_get: {
        parameters: {
            query?: {
                /** @description Category to sort by */
                sort_by?: string | null;
                /** @description Sort order: asc or desc */
                order?: components["schemas"]["SortOrder"];
                /** @description Start date for date range filter */
                start_date?: string | null;
                /** @description End date for date range filter */
                end_date?: string | null;
                /** @description Date range stays on stored snapshots, ignoring a live slate */
                settled?: boolean;
                /** @description Date range ranks only the teams that played in it */
                played_only?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeagueRankings"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_teams_list_api_teams__get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Team"][];
                };
            };
        };
    };
    get_team_detail_api_teams__team_id__get: {
        parameters: {
            query?: {
                /** @description Time period for player stats: season, last_7, last_15, last_30, custom */
                time_period?: components["schemas"]["StatTimePeriod"];
                /** @description Start date, required when time_period=custom */
                start?: string | null;
                /** @description End date, required when time_period=custom */
                end?: string | null;
            };
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_team_players_api_teams__team_id__players_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["app__models__team__TeamPlayers"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_team_roster_day_api_teams__team_id__roster_day_get: {
        parameters: {
            query?: {
                /** @description Day to show (YYYY-MM-DD, US Eastern); default today */
                date?: string | null;
            };
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RosterDay"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_team_roster_nights_api_teams__team_id__roster_nights_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RosterNights"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_today_hub_api_league_today_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TodayHub"];
                };
            };
        };
    };
    get_recap_night_api_league_recap_night_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecapNight"];
                };
            };
        };
    };
    get_rank_changes_api_league_rank_changes_get: {
        parameters: {
            query?: {
                mode?: string;
                /** @description Stored periods only, ignoring a live slate */
                settled?: boolean;
                /** @description With settled: that night's moves (the recap-night's night). Default: the newest ledger night */
                night?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankChanges"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_league_summary_api_league_summary_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeagueSummary"];
                };
            };
        };
    };
    get_league_shots_api_league_shots_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeagueShotsData"];
                };
            };
        };
    };
    get_lineup_slots_api_league_lineup_slots_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LineupSlots"];
                };
            };
        };
    };
    get_draft_report_api_league_draft_report_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftReport"];
                };
            };
        };
    };
    get_league_activity_api_league_activity_get: {
        parameters: {
            query?: {
                /** @description Category weights for the z-scores and ranks, 0 to 2, such as `AST:1.3,FT%:0`. A category left out counts once. */
                weights?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeagueActivity"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_latest_moves_api_league_activity_latest_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LatestMoves"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_player_league_history_api_league_players__player_id__history_get: {
        parameters: {
            query?: {
                /** @description Category weights for the z-scores and ranks, 0 to 2, such as `AST:1.3,FT%:0`. A category left out counts once. */
                weights?: string | null;
            };
            header?: never;
            path: {
                player_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerLeagueHistory"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_heatmap_api_analytics_heatmap_get: {
        parameters: {
            query?: {
                /** @description Start date for date range filter */
                start_date?: string | null;
                /** @description End date for date range filter */
                end_date?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HeatmapData"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_over_time_api_analytics_over_time_get: {
        parameters: {
            query?: {
                source?: string;
                /** @description Comma-separated team IDs */
                team_ids?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankingsOverTimeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_all_players_api_players__get: {
        parameters: {
            query?: {
                /** @description Page number */
                page?: number;
                /** @description Players per page */
                limit?: number;
                /** @description Time period for stats: season, last_night, last_7, last_15, last_30, custom */
                time_period?: components["schemas"]["StatTimePeriod"];
                /** @description Start date, required when time_period=custom */
                start?: string | null;
                /** @description End date, required when time_period=custom */
                end?: string | null;
                /** @description all, free_agents (status FREEAGENT) or waivers (status WAIVERS, soonest waiver_clears_at first) */
                availability?: components["schemas"]["PlayerAvailability"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedPlayers"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_injuries_api_injuries__get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InjuryRecord"][];
                };
            };
        };
    };
    get_injury_badges_api_injuries_badges_get: {
        parameters: {
            query?: {
                /** @description YYYY-MM-DD (ET); default today */
                date?: string | null;
                /** @description Include explicit Available entries from the NBA report */
                include_available?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InjuryBadgesResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_notifications_api_injuries_notifications_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InjuryNotification"][];
                };
            };
        };
    };
    get_injury_status_api_injuries_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InjuryStatus"];
                };
            };
        };
    };
    injury_stream_api_injuries_stream_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Server-sent events. An unnamed event's data is an InjuryNotification; a fetch_update event's data is {report_time}: a report was just read. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": string;
                };
            };
        };
    };
    get_estimator_results_api_estimator_results_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EstimatorResults"];
                };
            };
        };
    };
    list_nba_teams_api_nba_teams__get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NbaTeamInfo"][];
                };
            };
        };
    };
    get_results_api_nba_teams__team_id__results_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamGameResult"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_depth_chart_api_nba_teams__team_id__depthchart_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamDepthChart"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_b2b_rest_api_nba_teams__team_id__b2b_rest_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamB2bRestResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_nba_player_api_nba_players__player_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                player_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NbaPlayerBio"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_nba_player_games_api_nba_players__player_id__games_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                player_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerGameLogResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_nba_player_seasons_api_nba_players__player_id__seasons_get: {
        parameters: {
            query?: {
                /** @description How many completed seasons to return */
                limit?: number;
            };
            header?: never;
            path: {
                player_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerSeasonHistoryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_nba_player_stats_api_nba_players__player_id__stats_get: {
        parameters: {
            query?: {
                /** @description Time period for stats: season, last_7, last_15, last_30, custom */
                time_period?: components["schemas"]["StatTimePeriod"];
                /** @description Start date, required when time_period=custom */
                start?: string | null;
                /** @description End date, required when time_period=custom */
                end?: string | null;
            };
            header?: never;
            path: {
                player_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NbaPlayerStatsResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_minigame_players_api_minigames_players_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MinigamePlayerBundle"];
                };
            };
        };
    };
    get_minigame_teams_api_minigames_teams_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NbaTeamOptions"];
                };
            };
        };
    };
    get_leaderboard_api_minigames__game_slug__leaderboard_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                game_slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MinigameLeaderboardResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    submit_leaderboard_api_minigames__game_slug__leaderboard_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                game_slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubmitLeaderboardRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MinigameLeaderboardResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    qualify_leaderboard_api_minigames__game_slug__leaderboard_qualify_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                game_slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QualifyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QualifyResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    who_am_i_feedback_api_minigames_who_am_i_feedback_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WhoAmIGuessRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WhoAmIGuessRow"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_known_game_dates_api_matchups_dates_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string[];
                };
            };
        };
    };
    get_upcoming_game_dates_api_matchups_upcoming_dates_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string[];
                };
            };
        };
    };
    get_current_slate_date_api_matchups_current_slate_date_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string | null;
                };
            };
        };
    };
    get_matchups_today_api_matchups_today_get: {
        parameters: {
            query?: {
                /** @description YYYYMMDD — must be a date the slate picker offers (upcoming or stored) */
                date?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerMatchupResponse"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    team_minutes_api_matchups_team_minutes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TeamMinutesRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamMinutesPlayer"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    player_next_game_projection_api_projections_player__player_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                player_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerNextGameProjection"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    predict_projection_api_projections_predict_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PredictProjectionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PredictProjectionResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_players_api_feature_store_players_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayersListResponse"];
                };
            };
        };
    };
    get_player_state_api_feature_store_players__player_id__state_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                player_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlayerStoreState"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_teams_api_feature_store_teams_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamsListResponse"];
                };
            };
        };
    };
    get_team_state_api_feature_store_teams__team_id__state_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeamStoreState"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_shooting_regression_api_trends_regression_get: {
        parameters: {
            query?: {
                window_days?: number;
                baseline_seasons?: number;
                mode?: "season" | "form";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegressionResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_minutes_movers_api_trends_minutes_get: {
        parameters: {
            query?: {
                window_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MinutesResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_usage_role_api_trends_usage_get: {
        parameters: {
            query?: {
                window_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_category_movers_api_trends_categories_get: {
        parameters: {
            query?: {
                window_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_player_game_log_api_trends_player__player_id__gamelog_get: {
        parameters: {
            query?: {
                window_days?: number;
                baseline_seasons?: number;
                mode?: "season" | "form";
            };
            header?: never;
            path: {
                player_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GameLogResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_player_shooting_breakdown_api_trends_player__player_id__shooting_breakdown_get: {
        parameters: {
            query?: {
                /** @description The player page's time frame: season, last_night, last_7, last_15, last_30, custom */
                time_period?: components["schemas"]["StatTimePeriod"];
                /** @description Start date, required when time_period=custom */
                start?: string | null;
                /** @description End date, required when time_period=custom */
                end?: string | null;
            };
            header?: never;
            path: {
                player_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShootingBreakdownResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    season_schedule_api_nba_schedule_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScheduleResponse"];
                };
            };
        };
    };
    next_games_api_nba_next_games_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NextGames"];
                };
            };
        };
    };
    season_window_api_nba_season_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NbaSeasonWindow"];
                };
            };
        };
    };
    scoreboard_api_nba_scoreboard_get: {
        parameters: {
            query?: {
                date?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CurrentNight"] | components["schemas"]["BoxScoreboard"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    scoreboard_values_api_nba_scoreboard_values_get: {
        parameters: {
            query: {
                date: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SlateValues"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    boxscore_api_nba_games__game_id__boxscore_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                game_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GameBoxScore"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    teams_api_nba_with_without_teams_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WithWithoutTeams"];
                };
            };
        };
    };
    team_api_nba_with_without__team_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                team_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WithWithoutTeamSeason"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_adp_index_api_adp_index_get: {
        parameters: {
            query?: {
                ranked_only?: boolean;
                sites?: string | null;
                rank_sites?: string | null;
                metric?: string;
                include_fringe?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdpIndexResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_adp_movers_api_adp_movers_get: {
        parameters: {
            query?: {
                metric?: string;
                sites?: string | null;
                mode?: string;
                from_date?: string | null;
                to_date?: string | null;
                top?: number | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdpMoversResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    refresh_adp_api_adp_refresh_post: {
        parameters: {
            query?: {
                provider?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProviderMeta"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_adp_api_adp__get: {
        parameters: {
            query?: {
                page?: number;
                page_size?: number;
                sort?: string;
                sort_dir?: string;
                q?: string | null;
                team?: string | null;
                pos?: string | null;
                ids?: string | null;
                ranked_only?: boolean;
                sites?: string | null;
                rank_sites?: string | null;
                metric?: string;
                include_fringe?: boolean;
                include_stats?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdpResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_adp_api_adp_get: {
        parameters: {
            query?: {
                page?: number;
                page_size?: number;
                sort?: string;
                sort_dir?: string;
                q?: string | null;
                team?: string | null;
                pos?: string | null;
                ids?: string | null;
                ranked_only?: boolean;
                sites?: string | null;
                rank_sites?: string | null;
                metric?: string;
                include_fringe?: boolean;
                include_stats?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdpResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_dates_api_surprises_dates_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string[];
                };
            };
        };
    };
    get_latest_api_surprises_latest_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NightSurprises"];
                };
            };
        };
    };
    get_period_api_surprises_period_get: {
        parameters: {
            query: {
                start: string;
                end: string;
                min_score?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PeriodSurprises"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_night_api_surprises__game_date__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                game_date: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NightSurprises"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    report_client_error_api_client_errors_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    root__get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    health_check_health_get: {
        parameters: {
            query?: {
                verbose?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}
