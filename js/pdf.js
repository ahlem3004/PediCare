/* ==========================================================================
   PediCare — pdf.js
   Génération de la fiche de confirmation de rendez-vous au format PDF
   avec jsPDF (bibliothèque chargée localement : assets/vendor/jspdf).
   ========================================================================== */
PC.pdf = (() => {
  const A4 = { w: 210, h: 297 };

  const COLORS = {
    navy: [15, 37, 68],
    blue: [37, 99, 235],
    blueDark: [29, 78, 216],
    blueSoft: [239, 246, 255],
    teal: [20, 184, 166],
    tealSoft: [240, 253, 250],
    ink: [23, 35, 58],
    muted: [100, 116, 139],
    line: [226, 232, 240],
    white: [255, 255, 255],
    success: [15, 157, 110],
    warn: [180, 83, 9],
    warnBg: [255, 247, 230],
    pale: [248, 251, 255]
  };

  const available = () => Boolean(window.jspdf && window.jspdf.jsPDF);
  const requireLib = () => {
    if (!available()) {
      throw new Error("La bibliothèque jsPDF n'a pas pu être chargée (assets/vendor/jspdf.umd.min.js).");
    }
    return window.jspdf.jsPDF;
  };

  /* jsPDF (police standard Helvetica/WinAnsi) ne gère pas certains caractères
     typographiques : on les remplace pour garantir un rendu propre. */
  const sanitize = (value) => String(value == null ? "" : value)
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u0152]/g, "OE").replace(/[\u0153]/g, "oe")
    .replace(/[\u0160]/g, "S").replace(/[\u0161]/g, "s")
    .replace(/[\u017D]/g, "Z").replace(/[\u017E]/g, "z")
    .replace(/\u20AC/g, "EUR")
    .replace(/[\u00A0\u202F]/g, " ");

  const safe = (value) => sanitize(value);

  function drawLogo(doc, x, y, scale = 1) {
    const s = scale;
    doc.setFillColor(...COLORS.blue);
    doc.roundedRect(x, y, 13 * s, 13 * s, 3.4 * s, 3.4 * s, "F");
    doc.setFillColor(...COLORS.teal);
    doc.circle(x + 10.1 * s, y + 3.1 * s, 2.5 * s, "F");
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(1.05 * s);
    doc.setLineCap("round");
    doc.line(x + 6.5 * s, y + 3.6 * s, x + 6.5 * s, y + 9.4 * s);
    doc.line(x + 3.6 * s, y + 6.5 * s, x + 9.4 * s, y + 6.5 * s);
    doc.setLineCap("butt");
  }

  const statusLabel = (status) => {
    switch (status) {
      case "confirmed": return "CONFIRMÉ";
      case "pending": return "EN ATTENTE";
      case "cancelled": return "ANNULÉ";
      case "completed": return "TERMINÉ";
      default: return safe(status).toUpperCase();
    }
  };

  function build({ appointment, doctor, child, parent, options = {} }) {
    const JsPDF = requireLib();
    const doc = new JsPDF({ unit: "mm", format: "a4", compress: true });
    const U = PC.util;
    const M = 15;                 // marge
    const W = A4.w - M * 2;       // largeur utile
    const appt = appointment || {};
    const docDoctor = doctor || {};
    const docChild = child || {};
    const docParent = parent || {};

    /* ---------- Fond ---------- */
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, A4.w, A4.h, "F");

    /* ---------- En-tête ---------- */
    doc.setFillColor(...COLORS.navy);
    doc.rect(0, 0, A4.w, 44, "F");
    doc.setFillColor(...COLORS.blue);
    doc.circle(184, -8, 42, "F");
    doc.setFillColor(...COLORS.teal);
    doc.circle(206, 34, 22, "F");

    drawLogo(doc, M, 12, 1.18);

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(19);
    doc.text("PediCare", M + 18, 19.4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(196, 216, 240);
    doc.text("PLATEFORME DE GESTION DES RENDEZ-VOUS PÉDIATRIQUES", M + 18, 24.4);
    doc.text(`Tiaret, Algérie  ·  ${PC.config.phone}  ·  ${PC.config.email}`, M + 18, 29.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.4);
    doc.setTextColor(255, 255, 255);
    doc.text("FICHE DE RENDEZ-VOUS", A4.w - M, 18, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(178, 234, 226);
    doc.text(`Réf. ${safe(appt.code)}`, A4.w - M, 23.4, { align: "right" });
    doc.text(`Émise le ${U.formatDate(new Date())}`, A4.w - M, 28.2, { align: "right" });

    /* ---------- Bandeau titre ---------- */
    let y = 54;
    doc.setTextColor(...COLORS.navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text("Confirmation de rendez-vous", M, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.2);
    doc.setTextColor(...COLORS.muted);
    doc.text("Document de démonstration — présentez cette fiche (ou son QR) au cabinet.", M, y + 6.4);

    /* badges statut + code */
    const badgeText = statusLabel(appt.status);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const badgeW = doc.getTextWidth(badgeText) + 12;
    const badgeColor = appt.status === "confirmed" ? COLORS.success : appt.status === "cancelled" ? [220, 47, 69] : COLORS.warn;
    doc.setFillColor(...badgeColor);
    doc.roundedRect(A4.w - M - badgeW, y - 6.4, badgeW, 9, 4.5, 4.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.text(badgeText, A4.w - M - badgeW / 2, y - 0.4, { align: "center" });

    /* ---------- Carte code de vérification + QR ---------- */
    y = 70;
    const cardH = 30;
    doc.setFillColor(...COLORS.blueSoft);
    doc.roundedRect(M, y, W, cardH, 4, 4, "F");
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.35);
    doc.roundedRect(M, y, W, cardH, 4, 4, "S");

    doc.setTextColor(...COLORS.blueDark);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.text("CODE DE VÉRIFICATION UNIQUE", M + 7, y + 8.4);
    doc.setFontSize(19);
    doc.setTextColor(...COLORS.navy);
    doc.text(safe(appt.code), M + 7, y + 17.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text("Code généré automatiquement — vérifiable par le secrétariat du cabinet.", M + 7, y + 23.6);

    /* QR code simple (matrice pseudo-aléatoire déterministe à partir du code) */
    const qrSize = 23;
    const qrX = A4.w - M - qrSize - 6;
    const qrY = y + (cardH - qrSize) / 2;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(qrX - 2.5, qrY - 2.5, qrSize + 5, qrSize + 5, 2.4, 2.4, "F");
    const seedStr = `${appt.code}|${appt.id}|${PC.config.appName}`;
    let seed = 0;
    for (let i = 0; i < seedStr.length; i++) seed = (Math.imul(seed, 31) + seedStr.charCodeAt(i)) >>> 0;
    const cells = 17;
    const cell = qrSize / cells;
    const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0); return seed / 4294967296; };
    doc.setFillColor(...COLORS.navy);
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const finder = (r < 4 && c < 4) || (r < 4 && c > cells - 5) || (r > cells - 5 && c < 4);
        if (finder) continue;
        if (rnd() > 0.52) doc.rect(qrX + c * cell, qrY + r * cell, cell + 0.04, cell + 0.04, "F");
      }
    }
    [[0, 0], [cells - 4, 0], [0, cells - 4]].forEach(([c, r]) => {
      doc.setFillColor(...COLORS.navy);
      doc.rect(qrX + c * cell, qrY + r * cell, cell * 4, cell * 4, "F");
      doc.setFillColor(255, 255, 255);
      doc.rect(qrX + (c + 1) * cell, qrY + (r + 1) * cell, cell * 2, cell * 2, "F");
      doc.setFillColor(...COLORS.navy);
      doc.rect(qrX + (c + 1.35) * cell, qrY + (r + 1.35) * cell, cell * 1.3, cell * 1.3, "F");
    });

    /* ---------- Bloc patient / parent / pédiatre ---------- */
    y += cardH + 10;
    const colW = (W - 10) / 2;
    const blockH = 46;

    const drawBlock = (x, title, rows, accent) => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.35);
      doc.roundedRect(x, y, colW, blockH, 3.6, 3.6, "S");
      doc.setFillColor(...accent);
      doc.roundedRect(x, y, 1.7, blockH, 0.85, 0.85, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.blueDark);
      doc.text(title.toUpperCase(), x + 6, y + 8);
      let ry = y + 15.6;
      rows.forEach(([label, value]) => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.9);
        doc.setTextColor(...COLORS.muted);
        doc.text(label, x + 6, ry);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.2);
        doc.setTextColor(...COLORS.ink);
        const lines = doc.splitTextToSize(safe(value) || "—", colW - 12);
        doc.text(lines.slice(0, 2), x + 6, ry + 4.4);
        ry += 4.4 + Math.min(lines.length, 2) * 4 + 3.2;
      });
    };

    drawBlock(M, "Patient (enfant)", [
      ["Nom complet", safe(docChild.fullName || appt.childName || parent.childName)],
      ["Date de naissance / âge", docChild.birthDate ? `${PC.util.formatDateNumeric(docChild.birthDate)} · ${PC.util.ageFromBirth(docChild.birthDate)}` : "—"],
      ["Parent / tuteur", safe(docParent.fullName || appt.parentName)]
    ], COLORS.teal);

    drawBlock(M + colW + 10, "Pédiatre", [
      ["Médecin", safe(appt.docteurName || `Dr. ${docDoctor.firstName || ""} ${docDoctor.lastName || ""}`)],
      ["Spécialité", safe(docDoctor.specialty || "Pédiatrie")],
      ["Téléphone du cabinet", safe(docDoctor.phone || "—")]
    ], COLORS.blue);

    /* ---------- Bloc rendez-vous ---------- */
    y += blockH + 8;
    const infoH = 52;
    doc.setFillColor(...COLORS.pale);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(M, y, W, infoH, 3.6, 3.6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.blueDark);
    doc.text("DÉTAILS DU RENDEZ-VOUS", M + 6, y + 8);

    const cells4 = [
      ["Date", U.formatDate(safe(appt.date))],
      ["Heure", safe(appt.heure)],
      ["Motif", safe(appt.motif || "Consultation")],
      ["Tarif indicatif", `${sanitize(Number(appt.fee || docDoctor.fee || PC.config.feeDefault).toLocaleString("fr-FR"))} DA`]
    ];
    cells4.forEach(([label, value], i) => {
      const cx = M + 6 + (i % 2) * (colW - 3);
      const cy = y + 17 + Math.floor(i / 2) * 15;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.9);
      doc.setTextColor(...COLORS.muted);
      doc.text(label.toUpperCase(), cx, cy);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.6);
      doc.setTextColor(...COLORS.navy);
      const lines = doc.splitTextToSize(safe(value) || "—", colW - 14);
      doc.text(lines.slice(0, 1), cx, cy + 5);
    });

    /* adresse du cabinet */
    const addr = safe(docDoctor.clinic || appt.clinic || "Cabinet médical, Tiaret");
    doc.setDrawColor(226, 232, 240);
    doc.line(M + 6, y + infoH - 14.5, M + W - 6, y + infoH - 14.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(...COLORS.muted);
    doc.text("ADRESSE DU CABINET", M + 6, y + infoH - 8.6);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.6);
    doc.setTextColor(...COLORS.ink);
    doc.text(doc.splitTextToSize(addr, W - 12)[0], M + 42, y + infoH - 8.4);

    /* ---------- Message de confirmation ---------- */
    y += infoH + 9;
    doc.setFillColor(...COLORS.tealSoft);
    doc.setDrawColor(204, 251, 241);
    doc.roundedRect(M, y, W, 25, 3.4, 3.4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(13, 148, 136);
    doc.text("Message de confirmation", M + 6, y + 7.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(15, 118, 110);
    const message = options.message ||
      `Votre rendez-vous est bien enregistré. Merci de vous présenter au cabinet 10 minutes avant l'heure, avec le carnet de vaccination de l'enfant et cette fiche de confirmation. Pour toute annulation, utilisez votre espace PediCare ou contactez le secrétariat ${docDoctor.phone ? `au ${docDoctor.phone}` : ""}.`;
    doc.text(doc.splitTextToSize(message, W - 12).slice(0, 3), M + 6, y + 13);

    /* ---------- Pied de page ---------- */
    const footY = A4.h - 40;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(M, footY, A4.w - M, footY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(...COLORS.muted);
    const footLines = [
      "Document généré automatiquement par PediCare à des fins de démonstration universitaire.",
      "Les données médicales affichées sont fictives. Ce document ne constitue pas une pièce médicale officielle.",
      sanitize(`Généré le ${new Date().toLocaleString("fr-FR")} - ${PC.config.appName}, Tiaret (Algérie)`)
    ];
    footLines.forEach((line, i) => doc.text(line, M, footY + 6 + i * 4.2));

    drawLogo(doc, A4.w - M - 9, footY + 4, 0.72);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.navy);
    doc.text("PediCare", A4.w - M - 11.5, footY + 20, { align: "right" });

    return doc;
  }

  function filename(appointment) {
    const base = `PediCare-RDV-${String(appointment.code || appointment.id || "confirmation").replace(/[^\w-]/g, "")}`;
    return `${base}.pdf`;
  }

  function download({ appointment, doctor, child, parent, options }) {
    const doc = build({ appointment, doctor, child, parent, options });
    doc.save(filename(appointment));
    return filename(appointment);
  }

  function open({ appointment, doctor, child, parent, options }) {
    const doc = build({ appointment, doctor, child, parent, options });
    const url = doc.output("bloburl");
    window.open(url, "_blank");
  }

  function previewDataUrl({ appointment, doctor, child, parent, options }, scale = 1.4) {
    const doc = build({ appointment, doctor, child, parent, options });
    return doc.output("datauristring", { filename: filename(appointment) });
  }

  return { available, build, download, open, previewDataUrl, filename };
})();
