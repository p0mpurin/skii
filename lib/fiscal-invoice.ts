import type { Settings } from "./model";
import type { FiscalAddress, FiscalInvoice } from "./office-model";
import { requireRule } from "./rules";

function tag(name: string, value: string) {
  const escaped = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
  return "<" + name + ">" + escaped + "</" + name + ">";
}

function address(value: FiscalAddress) {
  return (
    "<Sede>" +
    tag("Indirizzo", value.street) +
    tag("CAP", value.zip) +
    tag("Comune", value.city) +
    tag("Provincia", value.province) +
    tag("Nazione", "IT") +
    "</Sede>"
  );
}

function vatId(value: string) {
  return (
    "<IdFiscaleIVA><IdPaese>IT</IdPaese>" +
    tag("IdCodice", value) +
    "</IdFiscaleIVA>"
  );
}

const amount = (cents: number) => (cents / 100).toFixed(2);

export function invoiceXml(settings: Settings, invoice: FiscalInvoice) {
  const xml = invoice.xml;
  const issuer = invoice.xmlIssuer ?? settings;
  const issuerId = issuer.taxId?.replace(/^IT/i, "");
  requireRule(xml, "Add XML details to this invoice first.");
  requireRule(
    issuer.fiscalAddress &&
      issuer.legalName &&
      issuer.legalName.length <= 80 &&
      issuerId &&
      /^[0-9]{11}$/.test(issuerId),
    "Set the school’s legal name, Italian VAT number and fiscal address first.",
  );
  const recipientVat = xml.vatId?.replace(/^IT/i, "");
  requireRule(
    recipientVat || invoice.taxCode,
    "Enter the recipient’s codice fiscale or VAT number.",
  );
  requireRule(
    invoice.number.length <= 20 && /[0-9]/.test(invoice.number),
    "XML invoice numbers must contain a digit and use at most 20 characters.",
  );
  const net = invoice.total - invoice.tax;
  requireRule(
    net > 0 && Math.round((net * xml.rate) / 100) === invoice.tax,
    "VAT does not match the taxable amount and rate.",
  );
  requireRule(
    (xml.rate === 0) === !!xml.nature,
    "Choose a VAT nature code for a zero-rate line.",
  );
  requireRule(
    invoice.customer.length <= 80,
    "XML recipient names must use at most 80 characters.",
  );
  const rate = xml.rate.toFixed(2);
  const nature = xml.nature ? tag("Natura", xml.nature) : "";
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<p:FatturaElettronica xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12">' +
    "<FatturaElettronicaHeader><DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese>" +
    tag("IdCodice", issuerId) +
    "</IdTrasmittente>" +
    tag("ProgressivoInvio", xml.sequence) +
    "<FormatoTrasmissione>FPR12</FormatoTrasmissione>" +
    tag("CodiceDestinatario", xml.recipientCode) +
    "</DatiTrasmissione><CedentePrestatore><DatiAnagrafici>" +
    vatId(issuerId) +
    "<Anagrafica>" +
    tag("Denominazione", issuer.legalName) +
    "</Anagrafica><RegimeFiscale>RF01</RegimeFiscale>" +
    "</DatiAnagrafici>" +
    address(issuer.fiscalAddress) +
    "</CedentePrestatore>" +
    "<CessionarioCommittente><DatiAnagrafici>" +
    (recipientVat ? vatId(recipientVat) : "") +
    (invoice.taxCode ? tag("CodiceFiscale", invoice.taxCode) : "") +
    "<Anagrafica>" +
    tag("Denominazione", invoice.customer) +
    "</Anagrafica></DatiAnagrafici>" +
    address(xml.recipientAddress) +
    "</CessionarioCommittente></FatturaElettronicaHeader>" +
    "<FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Divisa>EUR</Divisa>" +
    tag("Data", invoice.date) +
    tag("Numero", invoice.number) +
    tag("ImportoTotaleDocumento", amount(invoice.total)) +
    "</DatiGeneraliDocumento></DatiGenerali><DatiBeniServizi><DettaglioLinee><NumeroLinea>1</NumeroLinea>" +
    tag("Descrizione", xml.description) +
    tag("PrezzoUnitario", amount(net)) +
    tag("PrezzoTotale", amount(net)) +
    tag("AliquotaIVA", rate) +
    nature +
    "</DettaglioLinee><DatiRiepilogo>" +
    tag("AliquotaIVA", rate) +
    nature +
    tag("ImponibileImporto", amount(net)) +
    tag("Imposta", amount(invoice.tax)) +
    "</DatiRiepilogo></DatiBeniServizi></FatturaElettronicaBody></p:FatturaElettronica>";
  return { body, filename: "IT" + issuerId + "_" + xml.sequence + ".xml" };
}
