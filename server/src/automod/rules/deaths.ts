// The deaths of one step, shared by the night kill and the day kill: Tough
// lives, the [Killed …] lines the vote scanner records (Decision A), the
// reveals, Brutal Kill chains, and then the promotions.
//
// Fixed old bug 14: a Brutal Kill skips a seat already killed in the same
// post by comparing seats exactly (the old regex on ids took 5 for 15).

import { blockedSeats } from './blocks.ts';
import { latestOrder, type Random, type RuleOrder, type RuleSeat, type RuleTemplate } from './model.ts';
import { promotionFor, type Promotion } from './promotion.ts';
import { revealText } from './reveal.ts';

export interface Notice {
  seatId: number;
  text: string;
}

/** An order Cassandra gives on a seat's behalf (a priest's or Random Role Seer's view). */
export interface NewOrder {
  seatId: number;
  action: string;
  targetSeat: number;
  day: number;
}

export interface DeathsOutcome {
  /** The thread post's lines after the phase line ("[b][Killed P3][/b]\n", reveals). */
  post: string;
  /** The seats killed, in order. */
  killed: number[];
  /** Tough seats that lost a life: seat → lives left. */
  toughLives: Map<number, number>;
  notices: Notice[];
  promotions: Promotion[];
  /** Seats whose game actions are locked. */
  locks: number[];
  orders: NewOrder[];
}

/** A step's working state. */
export class Deaths {
  readonly template: RuleTemplate;
  readonly orders: readonly RuleOrder[];
  readonly day: number;
  readonly before: readonly RuleSeat[];
  readonly seats: Map<number, RuleSeat>;
  readonly blocked: Set<number>;
  readonly out: DeathsOutcome = { post: '', killed: [], toughLives: new Map(), notices: [], promotions: [], locks: [], orders: [] };

  constructor(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number) {
    this.template = template;
    this.orders = orders;
    this.day = day;
    this.before = seats;
    this.seats = new Map(seats.map((s) => [s.id, { ...s }]));
    this.blocked = blockedSeats(template, seats, orders, day);
  }

  seat(id: number): RuleSeat | undefined {
    return this.seats.get(id);
  }

  /** Whether the seat can still die in this step. */
  canDie(id: number): boolean {
    return this.seats.get(id)?.alive === true;
  }

  /** A kill lands on a seat: a Tough life spares it (false), else it dies with its reveal and Brutal Kill. */
  strike(id: number): boolean {
    const s = this.seats.get(id);
    if (!s || !s.alive) return false;
    if (s.attributes.includes('Tough') && s.toughLives > 0) {
      s.toughLives -= 1;
      this.out.toughLives.set(id, s.toughLives);
      this.out.notices.push({ seatId: id, text: `You were targeted for a Kill; you have ${s.toughLives} ${s.toughLives === 1 ? 'life' : 'lives'} left.` });
      return false;
    }
    s.alive = false;
    this.out.killed.push(id);
    this.out.post += `[b][Killed ${s.name}][/b]\n${revealText(this.template, s, this.before)}`;
    if (s.attributes.includes('Brutal')) this.brutal(s);
    return true;
  }

  /** A Brutal seat's dying kill: its Brutal Kill order, unless a witch blocked it. */
  private brutal(s: RuleSeat): void {
    if (this.blocked.has(s.id)) return;
    const target = latestOrder(this.orders, s.id, 'Brutal Kill', this.day)?.targetSeat ?? null;
    if (target !== null && this.canDie(target)) this.strike(target);
  }

  /** After the deaths: each dead seat's role passes on, in order of death. */
  promote(random: Random): void {
    for (const id of this.out.killed) {
      const p = promotionFor(this.template, this.seats.get(id)!, [...this.seats.values()], random);
      if (!p) continue;
      this.seats.get(p.seatId)!.promotedId = p.promotedId;
      this.out.promotions.push(p);
      this.out.notices.push({ seatId: p.seatId, text: p.notice });
    }
  }

  /** Living seats now (after this step's deaths). */
  living(): RuleSeat[] {
    return [...this.seats.values()].filter((s) => s.alive);
  }
}
