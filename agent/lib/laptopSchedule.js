"use strict";

// Windows Task Scheduler entries that run auto-apply from this laptop. Made with
// PowerShell, not schtasks, for the settings a laptop needs: run on battery, and
// start as soon as possible after a time the laptop was asleep or off. The run
// happens in a hidden window and writes to agent/data/apply-local.log.

const path = require("node:path");

const psQuote = (text) => `'${String(text).replace(/'/g, "''")}'`;
const taskName = (time) => `NextOffer auto-apply ${time.replace(":", "")}`;

// "9:00" -> "09:00"; null when it isn't a time of day.
function clockTime(text) {
  const match = String(text).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

// The batch file the task runs: this repo, this Node, one user's queue, a log.
function batchFile({ repoDir, nodePath, user }) {
  return `@echo off\r\ncd /d "${repoDir}"\r\n"${nodePath}" agent\\run.js apply --local --user=${user} >> agent\\data\\apply-local.log 2>&1\r\n`;
}

// The next time this clock time comes round, as local "YYYY-MM-DD HH:MM". A start
// already past today would count as missed, and catching up would run it at once.
function nextAt(time, now = new Date()) {
  const [hours, minutes] = time.split(":").map(Number);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (at <= now) at.setDate(at.getDate() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(hours)}:${pad(minutes)}`;
}

// The task's pieces as PowerShell, without registering (register: true adds it).
function taskCommand({ script, time, register = true, now = new Date() }) {
  const inner = `-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "& '${script.replace(/'/g, "''")}'"`;
  return [
    `$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${psQuote(inner)} -WorkingDirectory ${psQuote(path.dirname(script))}`,
    `$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]${psQuote(nextAt(time, now))})`,
    "$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew",
    register
      ? `Register-ScheduledTask -TaskName ${psQuote(taskName(time))} -Action $action -Trigger $trigger -Settings $settings -Description 'NextOffer: applies to your matched jobs from this laptop' -Force | Out-Null`
      : "[pscustomobject]@{ Execute = $action.Execute; Arguments = $action.Arguments; At = $trigger.StartBoundary; Battery = -not $settings.DisallowStartIfOnBatteries; StartWhenAvailable = $settings.StartWhenAvailable } | ConvertTo-Json -Compress",
  ].join("; ");
}

function runPowerShell(command, execFileSync = require("node:child_process").execFileSync) {
  return String(execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command], { stdio: "pipe" }));
}

module.exports = { batchFile, clockTime, nextAt, runPowerShell, taskCommand, taskName };
