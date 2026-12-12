// The parts of chess.com's Published-Data API responses this app uses,
// checked against real responses (December 2026).

export interface ChessComPlayer {
  username: string
  rating?: number
  // "win" for the winner; otherwise a code such as "checkmated", "resigned",
  // "timeout", "insufficient", "agreed", "repetition", "stalemate".
  result: string
}

export interface ChessComGame {
  url: string
  pgn?: string
  time_control: string // "180", "180+2", or "1/259200" for daily
  end_time: number // Unix seconds
  rated?: boolean
  time_class: string // "bullet" | "blitz" | "rapid" | "daily"
  rules: string // "chess" for standard chess; other values are variants
  eco?: string // opening URL, e.g. https://www.chess.com/openings/Pirc-Defense
  white: ChessComPlayer
  black: ChessComPlayer
}

export interface ArchivesResponse {
  archives: string[] // oldest first
}

export interface MonthResponse {
  games: ChessComGame[]
}
