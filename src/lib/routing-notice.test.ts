import assert from "node:assert/strict";
import { test } from "node:test";

import { LANGS, TRANSLATIONS } from "./i18n.ts";

test("each language describes the limits of direct routing without an external lookup", () => {
  for (const { code } of LANGS) {
    const t = TRANSLATIONS[code];
    assert.match(t.routeNotice, /\bIP\b/u, code);
    assert.ok(t.routeDetails.length > 0, code);
    assert.match(t.routeLimits, /URI/u, code);
    for (const label of ["Default", "roscom_routing", "eGames", "VK"]) {
      assert.ok(t.routeOther.includes(label), code);
    }
    const categories = [t.routeBanks, t.routePublic, t.routeStores, t.routeMaps, t.routeFood];
    assert.equal(new Set(categories).size, 5);
    for (const category of categories) {
      assert.ok(category.trim().length > 8, code);
      assert.doesNotMatch(category, /https?:|@|<[^>]+>/iu);
    }
    assert.match(t.routeStores, /Ozon.*Wildberries/u);
    assert.match(t.routePublic, /mos\.ru/u);
  }
});

test("Russian service names cover all 21 groups in the reviewed routing list", () => {
  const t = TRANSLATIONS.ru;
  for (const [line, services] of [
    [t.routeBanks, ["Т-Банк", "Сбер", "Альфа-Банк", "ВТБ", "СБП"]],
    [t.routePublic, ["Госуслуги", "ЕСИА", "ФНС", "mos.ru"]],
    [t.routeStores, ["Ozon", "Wildberries", "Авито", "Яндекс Маркет", "Циан"]],
    [t.routeMaps, ["Яндекс Go", "РЖД", "Аэрофлот", "2ГИС", "Яндекс Карты"]],
    [t.routeFood, ["Самокат", "Купер", "Яндекс Еда"]],
  ] as const) {
    for (const service of services)
      assert.ok(line.replaceAll("\u00a0", " ").includes(service), service);
  }
});
