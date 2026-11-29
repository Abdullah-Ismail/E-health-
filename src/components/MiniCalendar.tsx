"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, startOfMonth, startOfWeek,
} from "date-fns";

export interface CalendarEvent { id: string; at: string; title: string; subtitle: string }

export default function MiniCalendar({ events }: { events: CalendarEvent[] }) {
  const first = events[0] ? new Date(events[0].at) : new Date();
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selected, setSelected] = useState<Date>(first);

  // Weeks start on Saturday — the Iraqi working week runs Sunday–Thursday
  const days = useMemo(() => eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 6 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 6 }),
  }), [month]);
  const eventsOn = (d: Date) => events.filter((e) => isSameDay(new Date(e.at), d));
  const dayEvents = eventsOn(selected);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setMonth((m) => addMonths(m, -1))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Previous month">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-sm font-semibold text-slate-800">{format(month, "MMMM yyyy")}</div>
        <button onClick={() => setMonth((m) => addMonths(m, 1))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Next month">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">
        {["Sa", "Su", "Mo", "Tu", "We", "Th", "Fr"].map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
        {days.map((d) => {
          const has = eventsOn(d).length > 0;
          const sel = isSameDay(d, selected);
          return (
            <button key={d.toISOString()} onClick={() => setSelected(d)}
              className={`relative mx-auto grid h-8 w-8 place-items-center rounded-full transition
                ${!isSameMonth(d, month) ? "text-slate-300" : "text-slate-700"}
                ${sel ? "bg-health-600 !text-white font-semibold" : has ? "bg-health-50 text-health-800 font-semibold hover:bg-health-100" : "hover:bg-slate-100"}
                ${isToday(d) && !sel ? "ring-1 ring-health-400" : ""}`}
              aria-label={`${format(d, "d MMMM")}${has ? ", has appointment" : ""}`}>
              {format(d, "d")}
              {has && !sel && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-health-600" />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-3">
        <div className="mb-2 text-xs font-medium text-slate-500">{format(selected, "EEEE d MMMM")}</div>
        {dayEvents.length === 0 ? (
          <p className="text-sm text-slate-400">No appointments on this day.</p>
        ) : dayEvents.map((e) => (
          <Link key={e.id} href="/dashboard/appointments" className="mb-2 block rounded-xl border border-health-200 bg-health-50/50 px-3 py-2 hover:bg-health-50">
            <div className="text-sm font-medium text-slate-900">{format(new Date(e.at), "HH:mm")} · {e.title}</div>
            <div className="truncate text-xs text-slate-500">{e.subtitle}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
