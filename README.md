# Themis → Librus (Liniowe wpisywanie ocen)

Userscript dla przeglądarek (**Safari / Userscripts**, **Chrome / Firefox / Edge + Tampermonkey**), który pobiera wyniki list, kartkówek i sprawdzianów z systemu **Themis** (`themis.ii.uni.wroc.pl`), przelicza je liniowo na oceny w skali `1–6` (z plusami i minusami) i automatycznie wypełnia formularz seryjnego dodawania ocen w **Librus Synergia**.

Skrypt **nie klika automatycznie „Zapisz”** — wypełnia pola i podświetla je kolorami, żeby nauczyciel mógł zweryfikować oceny przed zatwierdzeniem.

---

## Funkcje

- **Liniowa skala ocen `0% → 1` do `100% → 6`** (16 równych stopni z `+` i `-`):
  `1, 1+, 2-, 2, 2+, 3-, 3, 3+, 4-, 4, 4+, 5-, 5, 5+, 6-, 6`
- **Obsługa spóźnień**:
  - **Listy / sprawdziany (domyślnie)**: `punkty = w_terminie + 0.5 × spóźnione`
  - **Kartkówki (wykrywane automatycznie po nazwie)**: `punkty = w_terminie + 0.6 × spóźnione` — w skali liniowej `60%` odpowiada dokładnie ocenie **`4`**, więc kartkówka poprawiona na maksa po czasie daje równo **`4`**
  - Możliwość ręcznego przełączenia na *tylko w terminie* lub *łącznie 100%* oraz ręcznej edycji maksymalnej liczby punktów
- **Automatyczny wybór kategorii w Librusie**:
  - nazwa zawiera `Kartkówka` → **kartkówka**
  - nazwa zawiera `Sprawdzian` → **sprawdzian**
  - nazwa zawiera `Lista` (lub inna) → **zadanie**
- **Automatyczny opis (komentarz)** — kopiuje nazwę listy/kartkówki z Themis (z możliwością edycji) i wpisuje ją jako komentarz do oceny (opcjonalnie z dopisaną liczbą punktów i procentem).
- **Wsparcie dla grup międzyoddziałowych** — kopiujesz wyniki raz na Themisie (np. grupa 2AB), a następnie wklejasz kolejno w klasie 2A i 2B w Librusie.
- **Trwałe mapowanie nicków** — uczniowie z pełnym imieniem i nazwiskiem (lub unikalnym nazwiskiem) dopasowywani są automatycznie. Dla kont pod nickiem wystarczy raz wybrać powiązanie z listy rozwijanej w Librusie — skrypt zapamiętuje je na stałe (`login_themis → user_id_librus`).
- **Wykluczanie uczniów spoza kursu + automatyczne `1`**:
  - Uczniowie niewykluczeni, którzy nie pojawili się w rankingu danej listy, dostają automatycznie **`1`** (podświetlone na czerwono).
  - Przy każdym wierszu w tabeli Librusa znajduje się przycisk **`✕`**, którym można na stałe wykluczyć dowolnego ucznia z kursu (nawet jeśli widnieje w rankingu) oraz **`Przywróć`**, aby cofnąć wykluczenie.

---

## Instalacja

### Safari (macOS) — darmowe rozszerzenie *Userscripts*
1. Zainstaluj darmową aplikację **Userscripts** z Mac App Store.
2. Włącz rozszerzenie w **Safari → Ustawienia → Rozszerzenia → Userscripts** i zezwól na dostęp do `themis.ii.uni.wroc.pl` oraz `synergia.librus.pl`.
3. Kliknij ikonę `</>` na pasku Safari → **Open Extension Page** → `+` → **New Javascript**.
4. Wklej zawartość pliku [`themis-to-librus.user.js`](./themis-to-librus.user.js) i zapisz (`Cmd + S`).

### Chrome / Firefox / Edge — *Tampermonkey*
1. Zainstaluj rozszerzenie **Tampermonkey**.
2. Kliknij ikonę rozszerzenia → **Utwórz nowy skrypt**.
3. Wklej zawartość pliku [`themis-to-librus.user.js`](./themis-to-librus.user.js) i zapisz (`Ctrl + S` / `Cmd + S`).

---

## Jak używać

1. **Na Themisie** otwórz ranking wybranej listy/kartkówki (np. `https://themis.ii.uni.wroc.pl/KL2M2026/ranks/3`).
2. W niebieskim pasku **Themis → Librus** sprawdź opis, tryb punktów i maks. pkt (wykrywane automatycznie z liczby zadań), a następnie kliknij **Kopiuj oceny do Librusa**.
3. **W Librusie** wejdź w **Oceny → Dodawanie seryjne ocen** dla danej klasy.
4. Kliknij **Wpisz oceny z Themisa**:
   - dopasowane oceny podświetlą się na zielono,
   - automatyczne jedynki (brak w rankingu) podświetlą się na czerwono,
   - kategoria i opis ustawią się automatycznie.
5. Przy pierwszym użyciu przypisz uczniów z nickami (przycisk **Zapamiętaj i wpisz**) oraz wyklucz uczniów spoza kursu (przycisk **`✕`**).
6. Sprawdź tabelę i kliknij **Zapisz** w Librusie. Jeśli grupa łączy kilka klas, przejdź do kolejnej klasy i powtórz krok 4.

---

## Skala przeliczania (przykłady dla 10 pkt)

| Punkty | Procent | Ocena |
|-------:|--------:|:-----:|
| 0 / 10 | 0% | `1` |
| 1 / 10 | 10% | `2-` |
| 2 / 10 | 20% | `2` |
| 3 / 10 | 30% | `3-` |
| 4 / 10 | 40% | `3` |
| 5 / 10 | 50% | `4-` |
| 6 / 10 | 60% | `4` |
| 7 / 10 | 70% | `5-` |
| 8 / 10 | 80% | `5` |
| 9 / 10 | 90% | `6-` |
| 10 / 10 | 100% | `6` |

> Aby dostosować dozwolone stopnie (np. wykluczyć `1+` lub `6-`), wystarczy edytować tablicę `GRADES` na początku pliku `themis-to-librus.user.js`.
