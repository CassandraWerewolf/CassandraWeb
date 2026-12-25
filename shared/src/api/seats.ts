// Moderator tools, part two (step 5.5b): sign-up, seats, roles and
// replacements. All need a login; who may do what is decided in SQL.
//
//   POST   /api/games/:id/signup                       → {id}  join a game in Sign-up (a new seat)
//   PUT    /api/games/:id/signup/confirm                       confirm you're still coming
//   DELETE /api/games/:id/signup                               leave a game in Sign-up
//   POST   /api/games/:id/seats            SeatAdd     → NewSeat  editors: add a player (an account, or a BGG name)
//   DELETE /api/games/:id/seats/:seat                          editors; before the game starts
//   PUT    /api/games/:id/seats/:seat      SeatFields          editors: change one seat
//   PUT    /api/games/:id/seats            SeatsSet            editors: change many seats at once
//   POST   /api/games/:id/roles/assign     RolesAssign         editors: hand out roles at random
//   POST   /api/games/:id/seats/:seat/replacement      → Changed  the seat's holder or a moderator: ask for a replacement
//   DELETE /api/games/:id/seats/:seat/replacement      → Changed  ... or withdraw the request
//   POST   /api/games/:id/seats/:seat/replace          → Handover  step into a seat that asks for a replacement
//   POST   /api/games/:id/seats/:seat/holders  HolderAdd → Handover  editors: put someone in the seat
//   DELETE /api/games/:id/seats/:seat/holders/latest           editors: undo the latest handover
//   GET    /api/role-types                     → RoleType[]  for the seat editor
// Every change answers {ok: true} unless it says otherwise.
//
// A new name for SeatAdd is checked on BGG first (no such user: 400 bad_name;
// BGG not answering: 502 bgg_error), and the account takes BGG's spelling.
// Joining, leaving and asking for a replacement record what BGG should be
// told (the player-list post, the thread replies, the moderators' GeekMail);
// the jobs service sends it.
import { z } from 'zod';
import { ColorInput } from './chatSetup.ts';

const id = z.number().int().positive();
/** Trimmed; an empty string means "none" (null). */
const optionalText = (max: number) =>
  z
    .string()
    .transform((t) => t.trim())
    .pipe(z.string().max(max))
    .transform((t) => (t === '' ? null : t))
    .nullable();

export const SeatAdd = z.union([
  z.strictObject({ userId: id }),
  z.strictObject({
    name: z
      .string()
      .transform((t) => t.trim())
      .pipe(z.string().min(1).max(50)),
  }),
]);
export type SeatAdd = z.input<typeof SeatAdd>;

export const NewSeat = z.object({ id, userId: id });
export type NewSeat = z.infer<typeof NewSeat>;

export const Team = z.enum(['Good', 'Evil', 'Other']);
export const SeatResult = z.enum(['Won', 'Lost']);
export const DeathPhase = z.enum(['Day', 'Night']);

const seatFieldShape = {
  roleName: optionalText(100),
  /** A role type's id (GET /api/role-types). */
  roleType: id,
  team: Team.nullable(),
  /** The seat's own result; null follows the team and the winner. */
  result: SeatResult.nullable(),
  alias: optionalText(50),
  aliasColor: ColorInput,
  /** null: alive. */
  deathPhase: DeathPhase.nullable(),
  deathDay: z.number().int().min(0).max(999).nullable(),
  /** HTML, cleaned on the way in (links kept). */
  modComment: z.string().max(10_000).nullable(),
};
const atLeastOne = (s: Record<string, unknown>) => Object.keys(s).some((k) => k !== 'seat' && s[k] !== undefined);
const seatFields = z.strictObject(seatFieldShape).partial();

/** Only the fields sent change; null clears one. */
export const SeatFields = seatFields.refine(atLeastOne, 'Send at least one field.');
export type SeatFields = z.input<typeof SeatFields>;

export const SeatsSet = z.strictObject({
  seats: z
    .array(seatFields.extend({ seat: id }).refine(atLeastOne, 'Send at least one field.'))
    .min(1)
    .max(100),
});
export type SeatsSet = z.input<typeof SeatsSet>;

export const RolesAssign = z.strictObject({
  roles: z
    .array(
      z.strictObject({
        name: z
          .string()
          .transform((t) => t.trim())
          .pipe(z.string().min(1).max(100)),
        /** A hidden role goes into the moderator's comment, not the role name. */
        hidden: z.boolean(),
      }),
    )
    .min(1)
    .max(100),
});
export type RolesAssign = z.input<typeof RolesAssign>;

export const Changed = z.object({ changed: z.boolean() });
export type Changed = z.infer<typeof Changed>;

export const HolderAdd = z.strictObject({
  userId: id,
  /** The day or night the replacement came in. */
  period: DeathPhase,
  number: z.number().int().min(0).max(999),
});
export type HolderAdd = z.input<typeof HolderAdd>;

export const Handover = z.object({ holderNumber: z.number().int().min(2) });
export type Handover = z.infer<typeof Handover>;

export const RoleType = z.object({ id, type: z.string() });
export type RoleType = z.infer<typeof RoleType>;
