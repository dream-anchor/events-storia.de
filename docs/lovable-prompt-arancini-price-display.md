# Lovable-Prompt: Arancini Siciliani, falsche Ersatzanzeige entfernen

Die Migration liegt im Repo (`supabase/migrations/20270102120000_fix_arancini_price_display.sql`, gemerged mit #88).
Lovable spielt Migrationen nicht von selbst ein. Diesen Text in den Lovable-Chat des Projekts einfügen:

```
Bitte führe die Migration supabase/migrations/20270102120000_fix_arancini_price_display.sql aus.
Sie setzt bei genau einem Datensatz in public.menu_items (name = 'Arancini Siciliani', price = 7.50)
price_display von '4,50' auf NULL. Keine Schemaänderung, keine RLS-Änderung. Danach bitte melden,
wie viele Zeilen geändert wurden (erwartet: 1).
```

Prüfung danach: im Shop unter Fingerfood zeigt „Arancini Siciliani“ weiterhin 7,50 €; in den Daten ist `price_display` leer.
