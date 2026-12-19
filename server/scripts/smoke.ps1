# End-to-end smoke test against the running API.
# Exercises the exact workflows the UI performs, in order.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:5000'
$stamp = Get-Random
$email = "smoke$stamp@example.com"

function Show($label, $value) {
  Write-Output ("--- {0}" -f $label)
  Write-Output ($value | ConvertTo-Json -Depth 6 -Compress)
}

# 1. Register
$reg = Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" `
  -ContentType 'application/json' `
  -Body (@{ name = 'Smoke Tester'; email = $email; password = 'Password1' } | ConvertTo-Json)
$token = $reg.data.token
$hdr = @{ Authorization = "Bearer $token" }
Show 'register' @{ id = $reg.data.user.id; email = $reg.data.user.email; role = $reg.data.user.role }

# 2. Duplicate registration must be rejected
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" -ContentType 'application/json' `
    -Body (@{ name = 'Dup'; email = $email; password = 'Password1' } | ConvertTo-Json) | Out-Null
  Write-Output '!!! duplicate register unexpectedly succeeded'
} catch {
  Write-Output ('--- duplicate register -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 3. Bad login must be rejected
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" -ContentType 'application/json' `
    -Body (@{ email = $email; password = 'wrong-password' } | ConvertTo-Json) | Out-Null
  Write-Output '!!! bad login unexpectedly succeeded'
} catch {
  Write-Output ('--- bad login -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 4. Create a project
$proj = Invoke-RestMethod -Method Post -Uri "$base/api/projects" -Headers $hdr `
  -ContentType 'application/json' `
  -Body (@{ name = 'Payments'; key = 'PAY'; description = 'Checkout and refunds' } | ConvertTo-Json)
$projectId = $proj.data.project.id
Show 'create project' @{ id = $projectId; key = $proj.data.project.key; issueCount = $proj.data.project.issueCount }

# 5. Invalid project key must be rejected
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/projects" -Headers $hdr -ContentType 'application/json' `
    -Body (@{ name = 'Bad'; key = 'x'; description = '' } | ConvertTo-Json) | Out-Null
  Write-Output '!!! bad key unexpectedly accepted'
} catch {
  Write-Output ('--- bad project key -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 6. Create several issues with varied status/priority
$titles = @(
  'Gateway times out under load',
  'Refund email never sent',
  'Card token expires too early',
  'Tax rounding off by one cent',
  'Dashboard chart renders blank',
  'Webhook retries drop the body',
  'Currency switch loses precision',
  'Receipt PDF is misaligned',
  'Coupon field allows spaces',
  'Ledger entry duplicated on retry',
  'Search misses archived orders',
  'Session lost after password reset'
)
$priorities = @('critical', 'high', 'medium', 'low', 'high', 'medium')
$statuses = @('open', 'in_progress', 'review', 'resolved', 'closed', 'open')
$created = @()
for ($i = 0; $i -lt $titles.Count; $i++) {
  $body = @{
    project     = $projectId
    title       = $titles[$i]
    description = "Reproduction steps for: $($titles[$i]).`nExpected: a stable result. Actual: it fails."
    priority    = $priorities[$i % $priorities.Count]
    labels      = @('backend', 'payments')
  }
  if ($i -lt $statuses.Count -and $statuses[$i] -in @('resolved', 'closed')) {
    $body.status = $statuses[$i]
    $body.resolution = 'Fixed in release 1.4.2 and verified on staging.'
  }
  $issue = Invoke-RestMethod -Method Post -Uri "$base/api/issues" -Headers $hdr `
    -ContentType 'application/json' -Body ($body | ConvertTo-Json)
  $created += $issue.data.issue.id
}
Show 'created issues' @{ count = $created.Count; first = $created[0] }

# 7. Filter by status
$open = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&status=open" -Headers $hdr
Show 'filter status=open' @{ total = $open.data.pagination.total; titles = @($open.data.issues | ForEach-Object title) }

# 8. Filter by priority
$crit = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&priority=critical" -Headers $hdr
Show 'filter priority=critical' @{ total = $crit.data.pagination.total }

# 9. Search
$search = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&q=webhook" -Headers $hdr
Show 'search q=webhook' @{ total = $search.data.pagination.total; titles = @($search.data.issues | ForEach-Object title) }

# 10. Pagination
$page1 = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&limit=5&page=1" -Headers $hdr
$page2 = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&limit=5&page=2" -Headers $hdr
Show 'pagination' @{
  page1Count = $page1.data.issues.Count
  page2Count = $page2.data.issues.Count
  pages      = $page1.data.pagination.pages
  total      = $page1.data.pagination.total
  overlap    = (@($page1.data.issues.id) | Where-Object { $_ -in @($page2.data.issues.id) }).Count
}

# 11. Sort by priority
$sorted = Invoke-RestMethod -Uri "$base/api/issues?project=$projectId&sort=priority&limit=5" -Headers $hdr
Show 'sort=priority' @{ order = @($sorted.data.issues | ForEach-Object priority) }

# 12. Update an issue and add a comment
$target = $created[0]
$upd = Invoke-RestMethod -Method Patch -Uri "$base/api/issues/$target" -Headers $hdr `
  -ContentType 'application/json' -Body (@{ status = 'in_progress'; priority = 'critical' } | ConvertTo-Json)
Show 'patch issue' @{ status = $upd.data.issue.status; priority = $upd.data.issue.priority }

$cmt = Invoke-RestMethod -Method Post -Uri "$base/api/issues/$target/comments" -Headers $hdr `
  -ContentType 'application/json' -Body (@{ body = 'Confirmed on staging with 50 concurrent users.' } | ConvertTo-Json)
Show 'add comment' @{ id = $cmt.data.comment.id; count = @($upd.data.issue.comments).Count }

# 13. Resolution required for terminal status
try {
  Invoke-RestMethod -Method Patch -Uri "$base/api/issues/$target" -Headers $hdr -ContentType 'application/json' `
    -Body (@{ status = 'resolved' } | ConvertTo-Json) | Out-Null
  Write-Output '!!! resolving without a note unexpectedly succeeded'
} catch {
  Write-Output ('--- resolve without note -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 14. Dashboard
$dash = Invoke-RestMethod -Uri "$base/api/dashboard/overview" -Headers $hdr
Show 'dashboard' @{
  total          = $dash.data.total
  projectCount   = $dash.data.projectCount
  statusCounts   = $dash.data.statusCounts
  priorityCounts = $dash.data.priorityCounts
  recentCount    = @($dash.data.recentIssues).Count
}

# 15. Second user must not see this project
$email2 = "other$stamp@example.com"
$reg2 = Invoke-RestMethod -Method Post -Uri "$base/api/auth/register" -ContentType 'application/json' `
  -Body (@{ name = 'Outsider'; email = $email2; password = 'Password1' } | ConvertTo-Json)
$hdr2 = @{ Authorization = "Bearer $($reg2.data.token)" }
$listed = Invoke-RestMethod -Uri "$base/api/projects" -Headers $hdr2
Write-Output ('--- other user project list count = {0} (expect 0)' -f @($listed.data.projects).Count)
try {
  Invoke-RestMethod -Uri "$base/api/projects/$projectId" -Headers $hdr2 | Out-Null
  Write-Output '!!! other user could read the project'
} catch {
  Write-Output ('--- other user GET project -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}
try {
  Invoke-RestMethod -Uri "$base/api/issues?project=$projectId" -Headers $hdr2 | Out-Null
  Write-Output '!!! other user could list its issues'
} catch {
  Write-Output ('--- other user GET issues -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 16. Anonymous request is rejected
try {
  Invoke-RestMethod -Uri "$base/api/projects" | Out-Null
  Write-Output '!!! anonymous request allowed'
} catch {
  Write-Output ('--- anonymous GET projects -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 17. Malformed JSON body
try {
  Invoke-RestMethod -Method Post -Uri "$base/api/projects" -Headers $hdr -ContentType 'application/json' `
    -Body '{ not json' | Out-Null
  Write-Output '!!! malformed JSON accepted'
} catch {
  Write-Output ('--- malformed JSON -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

# 18. Unknown route
try {
  Invoke-RestMethod -Uri "$base/api/nope" -Headers $hdr | Out-Null
  Write-Output '!!! unknown route accepted'
} catch {
  Write-Output ('--- unknown route -> HTTP {0}: {1}' -f [int]$_.Exception.Response.StatusCode, $_.ErrorDetails.Message)
}

Write-Output ''
Write-Output 'SMOKE TEST COMPLETE'
