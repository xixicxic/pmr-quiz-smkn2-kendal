export type IdentityMode = "internal" | "external";

export type ParticipantStep =
  | "intro"
  | "login-pin"
  | "loading"
  | "identity"
  | "waiting"
  | "exam"
  | "result";

export interface ParticipantData {
  mode: IdentityMode;
  fullName: string;
  className: string;
  schoolName: string;
}