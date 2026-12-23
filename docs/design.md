# Aplikacija za trčanje: dizajn

Odobreno 22.12.2026. Izmena posle odobrenja: izvor podataka (vidi „Odakle podaci").

**Stanje 23.12.2026:** napravljene su tačke 1 do 4 (cilj, glas, plan, prilagođavanje) i uvoz fajlova iz Apple Health i Strave.
Direktno čitanje Apple Health-a je izbačeno, jer ne radi uz besplatan nalog. Ostaju trka protiv sebe i procena trke.

**Izgled:** crno-belo, tanke linije umesto kartica, prati svetlu ili tamnu temu telefona. Zelena i crvena samo za tempo i poruke o cilju.

## Context

Želiš svoju aplikaciju za trčanje na iPhone-u, u stilu Runna + Strava, cela na engleskom.
Tri stvari su srž: cilj po kilometrima, tempu i vremenu, glas koji te vodi dok trčiš, i planovi
napravljeni po tvom cilju i tvojim podacima. Aplikacija je za tebe, a kod može na GitHub.
Folder `C:\Projects\Running` je trenutno prazan, pa krećemo od nule.

## Šta uzimamo od Runne i Strave

| | Uzimamo | Radimo drugačije |
|---|---|---|
| **Runna** | Plan po cilju, jasan trening za danas, glas za tempo | Blaže povećanje opterećenja; glas te vodi i usred intervala |
| **Strava** | Snimanje, mapa, prolazi po kilometru, istorija | Bez društvenog dela i segmenata; samo ti protiv sebe |

## Kako dolazi na iPhone

Prava aplikacija, bez App Store-a. Web verzija otpada: GPS na njoj nije pouzdan kad se ekran zaključa.

- GitHub besplatno napravi aplikaciju (Mac ti ne treba), a ti je sa Windowsa kablom prebaciš na telefon.
- Sa besplatnim Apple nalogom aplikacija važi 7 dana, pa mora da se obnovi. Alat SideStore to radi
  na samom telefonu; računar treba samo prvi put.
- Ako ti obnavljanje dosadi, plaćeni Apple nalog (oko 99 USD godišnje) to rešava. Kod ostaje isti.

## Šta aplikacija radi

**1. Cilj trčanja.** Uneseš jedno ili dva polja, treće se izračuna:
- 8 km + 5:30/km = 44:00
- 10 km u 50:00 = 5:00/km
- 40 min + 6:00/km = 6,67 km
- Može i samo distanca, samo vreme, samo tempo ili slobodno trčanje. Intervali dolaze kroz plan.

**2. Glas.** Radi sa zaključanim ekranom i preko muzike, koju nakratko utiša.
- "Too slow. Go 15 seconds per kilometer faster."
- "Too fast. Go 15 seconds per kilometer slower."
- Na svakih 5 km: "5 kilometers in 27 minutes 30 seconds. Average 5 minutes 30 seconds per kilometer."
- Ćuti kad si u dobrom tempu. Ne reaguje na svaki skok GPS-a. Učestalost podešavaš.

**3. Plan.** Uneseš cilj (npr. 10 km ispod 50 min, do nekog datuma), koje dane možeš i dan za dugo trčanje.
- Početna forma se računa iz tvojih skorašnjih trčanja.
- Većina trčanja je lagana, uz jedno brže i jedno duže nedeljno. Svaka četvrta nedelja je lakša.
- Brži trening se menja iz nedelje u nedelju i prati cilj: prvo fartlek, uzbrdo i tempo, pa ponavljanja i piramida, a pred trku tempo trke.
- Dužine može da zada trkač: lagano i dugo trčanje sada i za 2 do 8 nedelja. Aplikacija upozori ako rast prelazi 10% nedeljno.
- Trening iz plana se otvara i pokreće dodirom. Tokom intervala ekran i zaključan ekran odbrojavaju deo koji traje.
- Neka lagana trčanja imaju kratke sprinteve, a neka duga brži kraj.
- Bez istorije, početna dužina dolazi iz najdužeg trčanja koje sad možeš.
- Kad aplikacija sama bira dužine, nijedno trčanje nije više od 10% duže od najdužeg u poslednjih 30 dana. U studiji na 5.205 trkača
  veći skokovi su bili povezani sa više povreda.
- Ako je cilj nerealan za dati rok, aplikacija to kaže i predloži drugi.
- Računa se jasnim formulama na telefonu: isti podaci daju isti plan, i za svaki trening piše zašto je tu.

**4. Plan se prilagođava.** Posle trčanja oceniš napor od 1 do 10.
- Propušten trening se ne nadoknađuje duplim.
- "I'm sick / injured" pauzira plan, a povratak je postepen.
- Ako su lagana trčanja teška, sledeća nedelja se olakšava.

**5. Trka protiv sebe.** Izabereš staro trčanje, a glas javlja: "You're 12 seconds ahead."

**6. Procena trke.** Vreme za 5 km, 10 km, polumaraton i maraton, kao raspon, ne kao lažno precizan broj.

## Odakle podaci

1. **Apple Health** je glavni izvor: trčanja i puls koje tamo šalju Strava i Xiaomi aplikacija.
   - Uz besplatan Apple nalog: Health aplikacija sama izveze sve podatke u fajl, a ti ga ubaciš u našu aplikaciju.
   - Uz plaćen nalog: aplikacija čita direktno, bez fajla.
2. **Strava izvoz** je jednokratan: sam preuzmeš arhivu naloga i ubaciš je, za stariju istoriju.
3. **Naša aplikacija**: svako novo trčanje se odmah računa.

Isto trčanje iz Strave i sa sata prepoznaje se i broji jednom. Direktnu vezu sa Stravom ne pravimo:
traži pretplatu i čuva podatke najviše 7 dana.

## Ekrani

```
 TODAY                RUN                  PLAN               PROGRESS
 Easy run             4.21 km              Week 3 of 10       10K: 51:10-53:00
 6 km @ 6:10/km       5:32 /km             Mon  rest          Weekly km (graph)
 Why: recovery        target 5:30  OK      Tue  6 km easy     Past runs
 [ START ]            23:18                Thu  intervals     Map + splits
 [ Custom run ]       [ PAUSE ]            Sun  12 km long
```

## Redosled rada

0. **Proba na tvom telefonu.** Mala aplikacija koja samo meri GPS, govori sa zaključanim ekranom i čita
   Apple Health. Ako nešto ovde ne radi, menjamo pristup pre nego što uložimo više.
1. **Trčanje:** cilj, GPS, glas, pauza, čuvanje, istorija. Od ovde možeš stvarno da je koristiš.
2. **Podaci:** Apple Health i Strava izvoz, bez duplikata.
3. **Plan** i prilagođavanje.
4. **Trka protiv sebe** i procena trke.

**Za kasnije:** predlog rute, puls uživo sa sata, izvoz na Stravu.
**Ne pravimo:** naloge, server, društvenu mrežu, verziju za sat.

## Rizici

- **GPS sa zaključanim ekranom:** drugi programeri prijavljuju prekide posle nekoliko minuta na novijem iOS-u. Zato je to prvo u probi.
- **Apple Health uz besplatan nalog:** Apple ga dozvoljava, ali po kodu od decembra 2026. ni SideStore ni iloader ne traže tu dozvolu za besplatan nalog. Očekujemo da direktno čitanje neće raditi. Proba to potvrđuje, a zamena je izvoz iz Health aplikacije.
- **Xiaomi podaci:** nije potvrđeno koliko detaljno Xiaomi šalje puls u Apple Health. Proveravamo na tvom telefonu.
- **GitHub:** tvoja trčanja otkrivaju gde živiš. Ostaju samo na telefonu, a izvezeni fajlovi nikad ne idu u repo.

## Tehnički, u par redova

React Native + Expo (TypeScript), podaci u lokalnoj bazi na telefonu. Izabrano jer se većina može razvijati
i testirati sa Windowsa; čist Swift bi tražio Mac za udoban rad.

- `app/`: četiri ekrana
- `src/core/`: računanje cilja, pravila za glas, plan, procena. Bez veze sa telefonom, pa se lako testira.
- `src/device/`: GPS, govor, Apple Health
- `.github/workflows/ios.yml`: pravljenje aplikacije za iPhone

## Provera

- **Faza 0, na telefonu:** najmanje 40 min napolju, zaključan ekran i muzika. Trasa bez prekida, glas se čuje,
  distanca do oko 3% razlike u odnosu na Stravu ili sat, Apple Health prikazuje poslednja trčanja, obnavljanje posle 7 dana radi.
- **Automatski testovi za `src/core/`:** sve kombinacije km/tempo/vreme, glas pušten preko snimljenog trčanja,
  plan nikad ne krši pravilo od 10%, propušten trening i bolest, isto trčanje iz dva izvora.
- **Posle svake faze:** jedno tvoje pravo trčanje pre prelaska na sledeću.

## Pristupi koje smo razmotrili

- **React Native + Expo (izabrano):** razvoj i testovi sa Windowsa, GitHub pravi iPhone verziju.
- **Swift:** najbliže iPhone-u, ali traži Mac za udoban rad.
- **Web aplikacija:** najlakša instalacija, ali GPS nije pouzdan sa zaključanim ekranom.

## Otvoreno

Tačan model Xiaomi sata i ime aplikacije ("Running" je radno ime).
