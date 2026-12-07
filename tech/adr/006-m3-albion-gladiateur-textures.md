# ADR 006 : passe M3 style Albion (gladiateur et sol)
- Date : 2026-12-02. Statut : accepté (demande explicite de l'utilisateur).
- Remplace, pour le joueur et le sol seulement : la bible « ni texture peinte ni contour » (ART_BIBLE §1, §6.2-C5, §6.3) et l'ADR 001 « pas de clip d'animation dans les GLB ».
- Textures peintes à la main 512x512 générées par script ; contour et rim light bleu sur le héros ; chanfreins ; anneau lumineux.
- Gladiateur : GLB riggé avec clips idle, run, attack, block, roll. La simulation reste maîtresse : les clips sont calés sur les temps de config.json (aucun changement de règle).
- Les noms d'os de l'ADR 001 et le budget art/blender/budgets.json (3000) restent valables.
- Repli : les formes simples actuelles si le GLB ou la texture ne charge pas.
- Ennemis, colonnes, tribune : inchangés tant que l'utilisateur n'a pas validé le look.
