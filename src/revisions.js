function nextRevision(document) {
  return document ? (Number(document.revision) || 0) + 1 : 0;
}

function revisionLabel(number, revision) {
  return revision > 0 ? `${number} Rev.${revision}` : number;
}

if (typeof module !== 'undefined') {
  module.exports = { nextRevision, revisionLabel };
}
