import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Countdown } from "../../components/Countdown";
import { countdownParts } from "../../lib/time";
import { FUTURE_WEBINAR, PAST_WEBINAR, webinarAt } from "../../test/fixtures";
import { renderWithProviders } from "../../test/utils";
import { NextWebinar } from "./NextWebinar";
import { DEFAULT_STARTS_AT, webinarIcs, webinarIsPast, webinarStart, webinarTimeZones } from "./status";

const NOW = Date.parse("2026-11-26T12:00:00-06:00");

describe("fecha del webinar", () => {
  it("usa startsAt y, si no viene, la fecha de respaldo", () => {
    expect(webinarStart(FUTURE_WEBINAR)).toBe(Date.parse(FUTURE_WEBINAR.startsAt));
    expect(webinarStart({ startsAt: "" })).toBe(Date.parse(DEFAULT_STARTS_AT));
  });

  it("calcula días, horas, minutos y segundos y nunca negativos", () => {
    const target = NOW + 2 * 864e5 + 3 * 36e5 + 5 * 6e4 + 7e3;
    expect(countdownParts(target, NOW)).toEqual({ days: 2, hours: 3, min: 5, sec: 7 });
    expect(countdownParts(NOW - 1000, NOW)).toEqual({ days: 0, hours: 0, min: 0, sec: 0 });
  });

  it("calcula la tabla de horarios por país desde startsAt", () => {
    expect(webinarTimeZones(webinarAt(DEFAULT_STARTS_AT)).map((r) => r[0])).toEqual(["20:00 Hrs", "21:00 Hrs", "22:00 Hrs"]);
  });

  it("genera el .ics con la hora real en UTC", () => {
    const ics = webinarIcs(webinarAt(DEFAULT_STARTS_AT), NOW);
    expect(ics).toContain("DTSTART:20261216T020000Z");
    expect(ics).toContain("DTEND:20261216T033000Z");
  });
});

describe("cuenta regresiva con fecha pasada", () => {
  it("Countdown no pinta 00/00/00 si la fecha ya pasó", () => {
    const { container } = renderWithProviders(<Countdown target={NOW - 60_000} now={NOW} />);
    expect(container.querySelector(".countdown")).toBeNull();
  });

  it("NextWebinar muestra 'Webinar concluido · ver grabaciones' y no 'Próximo webinar'", () => {
    expect(webinarIsPast(PAST_WEBINAR, NOW)).toBe(true);
    renderWithProviders(<NextWebinar webinar={PAST_WEBINAR} now={NOW} />);
    expect(screen.getByRole("link", { name: /Webinar concluido · ver grabaciones/ })).toHaveAttribute("href", "/academia?tab=webinars&sec=grabaciones");
    expect(screen.queryByText(/Próximo webinar/)).toBeNull();
    expect(screen.queryByText("00")).toBeNull();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.queryByRole("button", { name: /Registrarme/ })).toBeNull();
  });

  it("con fecha futura muestra la cuenta regresiva y el registro", () => {
    renderWithProviders(<NextWebinar webinar={FUTURE_WEBINAR} now={NOW} />);
    expect(screen.getByText("Próximo webinar · gratuito")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Registrarme/ })).toBeInTheDocument();
  });
});

describe("flyer del próximo webinar", () => {
  const CON_FLYER = { ...FUTURE_WEBINAR, slug: "oftalmologia", img: "https://cdn.example/flyer.jpg" };

  it("con flyer: fecha, horarios, cuenta regresiva y un botón sobrepuestos al flyer; abajo título y ponente", () => {
    const { container } = renderWithProviders(<NextWebinar webinar={CON_FLYER} now={NOW} />);
    const top = container.querySelector(".nw-top") as HTMLElement;
    const pie = container.querySelector(".nw-pie") as HTMLElement;
    expect(within(top).getByText("Próximo webinar · gratuito")).toBeInTheDocument();
    expect(top.querySelector(".pp-date")).not.toBeNull();
    expect(within(top).getByText("20:00 Hrs")).toBeInTheDocument();
    expect(within(top).getByRole("timer")).toBeInTheDocument();
    expect(within(top).getByRole("button", { name: /Registrarme/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("Ver grabaciones")).toBeNull();
    expect(screen.queryByText(/Exclusivo para profesionales/)).toBeNull();
    const flyer = screen.getByRole("link", { name: "Ver la página del webinar" });
    expect(flyer).toHaveAttribute("href", "/webinar/oftalmologia");
    expect(flyer.querySelector("img")).toHaveAttribute("src", "https://cdn.example/flyer.jpg");
    expect(within(pie).getByRole("heading", { name: FUTURE_WEBINAR.title })).toBeInTheDocument();
    expect(within(pie).getByText(FUTURE_WEBINAR.speaker, { exact: false })).toBeInTheDocument();
    /* El pie lleva la fecha con la hora. */
    expect(within(pie).getByText(new RegExp(`${FUTURE_WEBINAR.day} .*${FUTURE_WEBINAR.year} · ${FUTURE_WEBINAR.time}`))).toBeInTheDocument();
    /* Los datos van en el mismo contenedor que el flyer (sobrepuestos por CSS); título y ponente, después. */
    expect(flyer.parentElement).toBe(top.parentElement);
    expect(flyer.parentElement).toHaveClass("nw-media");
    expect(top.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("la cuenta regresiva corre cada segundo", () => {
    vi.useFakeTimers({ now: NOW });
    try {
      renderWithProviders(<NextWebinar webinar={{ ...CON_FLYER, startsAt: new Date(NOW + 65_000).toISOString() }} />);
      const seg = () => screen.getByText("seg").previousElementSibling?.textContent;
      expect(seg()).toBe("05");
      act(() => void vi.advanceTimersByTime(1000));
      expect(seg()).toBe("04");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin flyer: la tarjeta conserva los datos con un solo botón", () => {
    const { container } = renderWithProviders(<NextWebinar webinar={{ ...FUTURE_WEBINAR, img: "" }} now={NOW} />);
    expect(container.querySelector(".nw-flyer")).toBeNull();
    expect(screen.getByRole("heading", { name: FUTURE_WEBINAR.title })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("Ver grabaciones")).toBeNull();
  });
});
