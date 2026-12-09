-- Migration 0007 : points d'arrivée et de départ du voyage (aéroport ou ville)
alter table public.trips
  add column arrival_place text check (char_length(arrival_place) <= 120),
  add column departure_place text check (char_length(departure_place) <= 120);
grant update (arrival_place, departure_place) on public.trips to authenticated;
