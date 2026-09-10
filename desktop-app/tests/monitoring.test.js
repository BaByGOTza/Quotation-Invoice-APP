const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareMonitoringPage } = require('../src/renderer/monitoring');

test('filters, sorts, and paginates monitoring projects', () => {
  const documents = [
    { id: 'a', project_id: 'project-a', project_name: 'Alpha', customer_company: 'Acme', company_name: 'Seller', monitoring_status: 'completed', issue_date: '2026-09-03', updated_at: '2026-09-03T10:00:00Z' },
    { id: 'b', project_id: 'project-b', project_name: 'Beta', customer_company: 'Bravo', company_name: 'Seller', monitoring_status: 'quotation_pending_invoice', issue_date: '2026-09-02', updated_at: '2026-09-04T10:00:00Z' },
    { id: 'c', project_id: 'project-c', project_name: 'Gamma', customer_company: 'Acme', company_name: 'Seller', monitoring_status: 'invoice_pending_receipt', issue_date: '2026-09-01', updated_at: '2026-09-02T10:00:00Z' }
  ];

  const result = prepareMonitoringPage(documents, { query: 'acme', status: 'pending', sort: 'updated_desc', page: 1, pageSize: 1 });

  assert.equal(result.total, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(result.page, 1);
  assert.equal(result.projects[0].projectName, 'Gamma');
});

test('groups documents by project id instead of project name', () => {
  const documents = [
    { id: 'a', project_id: 'same-project', project_name: 'Alpha', company_id: 'seller', customer_company: 'Acme', monitoring_status: 'completed' },
    { id: 'b', project_id: 'same-project', project_name: 'Alpha (revised)', company_id: 'seller', customer_company: 'Acme', monitoring_status: 'completed' }
  ];

  const result = prepareMonitoringPage(documents, { page: 1, pageSize: 20 });

  assert.equal(result.total, 1);
  assert.equal(result.projects[0].documents.length, 2);
});

test('filters monitoring projects by a separate project name filter', () => {
  const documents = [
    { id: 'a', project_id: 'project-a', project_name: 'Alpha', customer_company: 'Acme', monitoring_status: 'completed' },
    { id: 'b', project_id: 'project-b', project_name: 'Beta', customer_company: 'Acme', monitoring_status: 'completed' }
  ];

  const result = prepareMonitoringPage(documents, { projectName: 'alpha', page: 1, pageSize: 20 });

  assert.equal(result.total, 1);
  assert.equal(result.projects[0].projectName, 'Alpha');
});

test('searches customer contact names even when a company name is present', () => {
  const documents = [
    { id: 'a', project_id: 'project-a', project_name: 'Alpha', customer_company: 'Acme', customer_name: "K' Sutthiporn", monitoring_status: 'completed' }
  ];

  const result = prepareMonitoringPage(documents, { query: "k' sutthiporn", page: 1, pageSize: 20 });

  assert.equal(result.total, 1);
  assert.equal(result.projects[0].projectName, 'Alpha');
});

test('filters monitoring projects by customer name', () => {
  const documents = [
    { id: 'a', project_id: 'project-a', project_name: 'Alpha', customer_company: 'Acme', customer_name: "K' Sutthiporn", monitoring_status: 'completed' },
    { id: 'b', project_id: 'project-b', project_name: 'Beta', customer_company: 'Acme', customer_name: "K' Chanasan", monitoring_status: 'completed' }
  ];

  const result = prepareMonitoringPage(documents, { customerName: "sutthiporn", page: 1, pageSize: 20 });

  assert.equal(result.total, 1);
  assert.equal(result.projects[0].projectName, 'Alpha');
});
