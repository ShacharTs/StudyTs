# Persist the installer choice so Windows Settings opens the uninstaller in the same language.
!define MUI_LANGDLL_REGISTRY_ROOT HKCU
!define MUI_LANGDLL_REGISTRY_KEY "Software\StudyTs\Installer"
!define MUI_LANGDLL_REGISTRY_VALUENAME "Language"
!define MUI_LANGDLL_ALWAYSSHOW
!define MUI_LANGDLL_ALLLANGUAGES

# Replaces electron-builder's default "app is running" check. The default only closes StudyTs.exe itself,
# so its utility server and any child process keep the database locked and the user has to restart the PC.
# Ask nicely first so the server can close the database cleanly, then force-end the whole tree.
# Shows a step in the details list and appends it to %TEMP%\StudyTs-install.log (the installer and uninstaller
# builds both expand customCheckAppRunning, so this is defined for both).
!macro studytsInstNote TEXT
  DetailPrint `${TEXT}`
  FileOpen $R7 "$TEMP\StudyTs-install.log" a
  FileSeek $R7 0 END
  FileWrite $R7 `${TEXT}$\r$\n`
  FileClose $R7
!macroend

!macro studytsCloseProcesses
  # Send a regular window close first. A standalone MCP server may have no window.
  nsExec::Exec `"$SYSDIR\cmd.exe" /D /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | find /I "${APP_EXECUTABLE_FILENAME}" > nul`
  Pop $0
  ${If} $0 == "0"
    DetailPrint "$(StudyTsCloseRequest)"
    nsExec::Exec `taskkill /T /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $0
    # Stop waiting as soon as the app and its helpers have exited.
    StrCpy $R6 0
    ${While} $R6 < 16
      nsExec::Exec `"$SYSDIR\cmd.exe" /D /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | find /I "${APP_EXECUTABLE_FILENAME}" > nul`
      Pop $0
      ${If} $0 != "0"
        ${Break}
      ${EndIf}
      Sleep 500
      IntOp $R6 $R6 + 1
    ${EndWhile}
    ${If} $R6 == 16
      DetailPrint "$(StudyTsForceClose)"
      nsExec::Exec `taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
      Pop $0
    ${EndIf}
  ${Else}
    DetailPrint "$(StudyTsClosed)"
  ${EndIf}
!macroend

# Ends only processes that belong to StudyTs: StudyTs.exe, and node.exe / electron helpers whose command line names the
# StudyTs MCP server or the unpacked StudyTs scripts. Other node processes (dev servers, editors) never match.
# The PowerShell exit code is the number of matching processes that are still alive after a grace period.
!macro studytsKillOwned
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$re='studyTsServer|electron\\migrate\.cjs|app\.asar\.unpacked\\electron\\'; $$f={ Get-CimInstance Win32_Process | Where-Object { $$_.ProcessId -ne $$PID -and (($$_.Name -ieq 'StudyTs.exe') -or ($$_.Name -match '^(node|node_repl)\.exe$$' -and $$_.CommandLine -match $$re)) } }; & $$f | ForEach-Object { taskkill /T /PID $$_.ProcessId | Out-Null }; Start-Sleep -Seconds 3; & $$f | ForEach-Object { taskkill /T /F /PID $$_.ProcessId | Out-Null }; Start-Sleep -Seconds 1; exit @(& $$f).Count"`
  Pop $R5
!macroend

# Stops StudyTs-owned processes, and asks the user to retry when one cannot be ended (for example a process of an
# elevated session, or an AI app such as Claude or Codex that keeps the MCP server alive). Setup never goes on silently.
!macro studytsEnsureClosed
  StrCpy $R4 0
  ${While} $R4 < 5
    !insertmacro studytsKillOwned
    ${If} $R5 == "0"
      ${Break}
    ${EndIf}
    IntOp $R4 $R4 + 1
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(StudyTsStillRunning)" /SD IDCANCEL IDRETRY +2
    ${Break}
  ${EndWhile}
  ${If} $R5 != "0"
    SetErrorLevel 1
    Abort "$(StudyTsStillRunning)"
  ${EndIf}
!macroend

!macro customCheckAppRunning
  # electron-builder hides the details list for the whole install section (SetDetailsPrint none), which is why the
  # progress page was empty. Turn it back on and list every step.
  SetDetailsPrint both
  !insertmacro studytsInstNote "$(StudyTsCheck)"
  !ifdef BUILD_UNINSTALLER
    # Same discovery as setup: StudyTs.exe plus the node processes that run the StudyTs MCP server.
    !insertmacro studytsEnsureClosed
  !else
    !insertmacro studytsCloseProcesses
    !insertmacro studytsEnsureClosed
    !insertmacro studytsInstNote "$(StudyTsExtract)"
  !endif
!macroend

# The welcome and finish pages use the selected wizard language.
!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  !include FileFunc.nsh

  Var studytsReDataHome
  Var studytsReCleanup
  Var studytsReLogsBox
  Var studytsReCacheBox
  Var studytsReCoursesBox
  Var studytsReSettingsBox

  # Shown only when StudyTs data already exists (a reinstall or update). Nothing is selected by default.
  # The functions live inside the macro, which electron-builder expands after its own includes (isUpdated needs them).
  !macro studytsReinstallPage
    Page custom studytsReinstallShow studytsReinstallLeave

  Function studytsReinstallShow
    SetShellVarContext current
    StrCpy $studytsReDataHome "$APPDATA\StudyTs"
    # No earlier data, a silent run or an automatic update: no questions.
    ${IfNot} ${FileExists} "$studytsReDataHome\*.*"
      Abort
    ${EndIf}
    ${If} ${Silent}
      Abort
    ${EndIf}
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(StudyTsReinstallTitle)" "$(StudyTsReinstallSub)"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 36u "$(StudyTsReinstallInfo)"
    Pop $0
    ${NSD_CreateCheckbox} 0 40u 100% 12u "$(StudyTsDeleteLogs)"
    Pop $studytsReLogsBox
    ${NSD_CreateCheckbox} 0 54u 100% 12u "$(StudyTsDeleteCache)"
    Pop $studytsReCacheBox
    ${NSD_CreateCheckbox} 0 68u 100% 12u "$(StudyTsDeleteCourses)"
    Pop $studytsReCoursesBox
    ${NSD_CreateCheckbox} 0 82u 100% 12u "$(StudyTsDeleteSettings)"
    Pop $studytsReSettingsBox
    nsDialogs::Show
  FunctionEnd

  Function studytsReinstallLeave
    StrCpy $studytsReCleanup ""
    StrCpy $R0 "0"
    ${NSD_GetState} $studytsReLogsBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsReCleanup "$studytsReCleanup,logs"
    ${EndIf}
    ${NSD_GetState} $studytsReCacheBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsReCleanup "$studytsReCleanup,cache"
    ${EndIf}
    ${NSD_GetState} $studytsReCoursesBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsReCleanup "$studytsReCleanup,courses"
      StrCpy $R0 "1"
    ${EndIf}
    ${NSD_GetState} $studytsReSettingsBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsReCleanup "$studytsReCleanup,settings"
      StrCpy $R0 "1"
    ${EndIf}
    ${If} $studytsReCleanup != ""
      # Drop the leading comma so the helper receives a clean comma-separated list.
      StrCpy $studytsReCleanup $studytsReCleanup "" 1
    ${EndIf}
    ${If} $R0 == "1"
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(StudyTsReinstallConfirm)" IDYES +2
      Abort
    ${EndIf}
  FunctionEnd
  !macroend

  !macro customInstall
    !insertmacro studytsInstNote "$(StudyTsShortcuts)"
    !insertmacro studytsInstNote "$(StudyTsDataLocation)"
    SetShellVarContext current
    # Reinstall: drop stale lock markers and delete the categories chosen on the cleanup page (none by default).
    ${If} ${FileExists} "$APPDATA\StudyTs\*.*"
      System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1") i'
      nsExec::ExecToLog `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar.unpacked\electron\uninstallHelper.cjs" cleanup "$APPDATA\StudyTs" "$studytsReCleanup"`
      Pop $R8
      System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", p 0) i'
      ${If} $R8 != "0"
        !insertmacro studytsInstNote "Cleanup exited with code $R8 (see the lines above); the install goes on."
      ${EndIf}
    ${EndIf}
    # Fresh machine (no database yet): nothing can hold the file, so the schema is created once here and the first
    # start needs no prompt. An existing database is never touched by setup; StudyTs asks before it upgrades it.
    ${IfNot} ${FileExists} "$APPDATA\StudyTs\studyts.db"
      !insertmacro studytsInstNote "$(StudyTsPreparingDatabase)"
      System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1") i'
      nsExec::ExecToLog `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar.unpacked\electron\migrate.cjs" "$APPDATA\StudyTs"`
      Pop $R8
      System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", p 0) i'
      ${If} $R8 != "0"
        !insertmacro studytsInstNote "Database setup exited with code $R8 (see the lines above)."
        SetErrorLevel 1
        Abort "$(StudyTsMigrationError)"
      ${EndIf}
    ${Else}
      !insertmacro studytsInstNote "$(StudyTsKeepingDatabase)"
    ${EndIf}
    !insertmacro studytsInstNote "$(StudyTsInstalled)"
  !macroend

  !macro customWelcomePage
    !insertmacro skipPageIfUpdated
    !define MUI_WELCOMEPAGE_TITLE "$(StudyTsWelcome)"
    !define MUI_WELCOMEPAGE_TEXT "$(StudyTsWelcomeText)"
    !insertmacro MUI_PAGE_WELCOME
    !insertmacro studytsReinstallPage
  !macroend

  !macro customFinishPage
    !ifndef HIDE_RUN_AFTER_FINISH
      Function StartApp
        ${if} ${isUpdated}
          StrCpy $1 "--updated"
        ${else}
          StrCpy $1 ""
        ${endif}
        ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
      FunctionEnd

      !define MUI_FINISHPAGE_RUN
      !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !endif
    !define MUI_FINISHPAGE_NOAUTOCLOSE
    !define MUI_FINISHPAGE_TITLE "$(StudyTsThanks)"
    !define MUI_FINISHPAGE_TEXT "$(StudyTsFinishText)"
    !insertmacro MUI_PAGE_FINISH
  !macroend
!endif

# StudyTs installs for the current user only, so the assisted installer never shows the "for all users" page.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

# Inserted after electron-builder's common settings, so these win over its "never show details".
!macro customHeader
  !include "installerMessages.nsh"
  ShowInstDetails show
  !ifdef BUILD_UNINSTALLER
    ShowUninstDetails show
  !endif
!macroend

!ifdef BUILD_UNINSTALLER

# The uninstaller uses the same independent categories for the options page and for silent runs.
# /STUDYTS_EXPORT=<zip> saves a ZIP before any cleanup, and /STUDYTS_FORGET_MCP removes AI app entries.
# An update (--updated) skips cleanup and leaves AI app entries intact.

# Electron-builder also handles this legacy switch internally. Reject it before that code can remove app data.
!macro customUnInit
  !insertmacro MUI_UNGETLANGUAGE
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${IfNot} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(StudyTsLegacyDeleteOptions)" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

Var studytsDataHome
Var studytsExport
Var studytsZip
Var studytsCleanup
Var studytsForgetMcp
Var studytsSummary
Var studytsZipField
Var studytsExportBox
Var studytsBrowse
Var studytsLogsBox
Var studytsCacheBox
Var studytsCoursesBox
Var studytsSettingsBox
Var studytsMcpBox

# Every step is also written to %TEMP%\StudyTs-uninstall.log.
# Stay on the progress page when it ends, so every step and deleted file can be read before Next.
!define MUI_UNFINISHPAGE_NOAUTOCLOSE
!define MUI_FINISHPAGE_TITLE "$(StudyTsUninstalled)"
!define MUI_FINISHPAGE_TEXT "$studytsSummary"
!define MUI_FINISHPAGE_TEXT_LARGE

!macro studytsDefaults
  SetShellVarContext current
  StrCpy $studytsDataHome "$APPDATA\StudyTs"
  ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6
  StrCpy $studytsZip "$DESKTOP\StudyTs-backup-$2-$1-$0.zip"
  StrCpy $studytsExport "1"
  StrCpy $studytsCleanup ""
  StrCpy $studytsForgetMcp "0"
!macroend

!macro studytsReadCategory BOX CATEGORY
  ${NSD_GetState} ${BOX} $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $studytsCleanup "$studytsCleanup,${CATEGORY}"
  ${EndIf}
!macroend

!macro customUnWelcomePage
  !include nsDialogs.nsh
  !include FileFunc.nsh

  UninstPage custom un.studytsOptionsShow un.studytsOptionsLeave

  Function un.studytsToggleExport
    ${NSD_GetState} $studytsExportBox $0
    ${If} $0 == ${BST_CHECKED}
      EnableWindow $studytsZipField 1
      EnableWindow $studytsBrowse 1
    ${Else}
      EnableWindow $studytsZipField 0
      EnableWindow $studytsBrowse 0
    ${EndIf}
  FunctionEnd

  Function un.studytsBrowse
    ${NSD_GetText} $studytsZipField $0
    nsDialogs::SelectFileDialog save "$0" "$(StudyTsZipFilter)"
    Pop $0
    ${If} $0 != ""
      ${NSD_SetText} $studytsZipField $0
    ${EndIf}
  FunctionEnd

  Function un.studytsOptionsShow
    !insertmacro studytsDefaults
    !insertmacro MUI_HEADER_TEXT "$(StudyTsUninstall)" "$(StudyTsChooseData)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 24u "$(StudyTsFolder)"
    Pop $0

    ${NSD_CreateCheckbox} 0 30u 100% 12u "$(StudyTsBackupBox)"
    Pop $studytsExportBox
    ${NSD_Check} $studytsExportBox
    ${NSD_OnClick} $studytsExportBox un.studytsToggleExport
    ${NSD_CreateText} 12u 44u -70u 12u "$studytsZip"
    Pop $studytsZipField
    ${NSD_CreateButton} -54u 43u 54u 14u "$(StudyTsBrowse)"
    Pop $studytsBrowse
    ${NSD_OnClick} $studytsBrowse un.studytsBrowse

    ${NSD_CreateCheckbox} 0 62u 100% 12u "$(StudyTsDeleteLogs)"
    Pop $studytsLogsBox
    ${NSD_CreateCheckbox} 0 75u 100% 12u "$(StudyTsDeleteCache)"
    Pop $studytsCacheBox
    ${NSD_CreateCheckbox} 0 88u 100% 12u "$(StudyTsDeleteCourses)"
    Pop $studytsCoursesBox
    ${NSD_CreateCheckbox} 0 101u 100% 12u "$(StudyTsDeleteSettings)"
    Pop $studytsSettingsBox
    ${NSD_CreateCheckbox} 0 117u 100% 12u "$(StudyTsRemoveAi)"
    Pop $studytsMcpBox

    nsDialogs::Show
  FunctionEnd

  Function un.studytsOptionsLeave
    ${NSD_GetState} $studytsExportBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsExport "1"
    ${Else}
      StrCpy $studytsExport "0"
    ${EndIf}
    ${NSD_GetText} $studytsZipField $studytsZip
    StrCpy $studytsCleanup ""
    !insertmacro studytsReadCategory $studytsLogsBox logs
    !insertmacro studytsReadCategory $studytsCacheBox cache
    !insertmacro studytsReadCategory $studytsCoursesBox courses
    !insertmacro studytsReadCategory $studytsSettingsBox settings
    ${NSD_GetState} $studytsMcpBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $studytsForgetMcp "1"
    ${Else}
      StrCpy $studytsForgetMcp "0"
    ${EndIf}

    ${If} $studytsExport == "1"
    ${AndIf} $studytsZip == ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(StudyTsChooseBackup)"
      Abort
    ${EndIf}
    ${If} $studytsCleanup != ""
    ${AndIf} $studytsExport == "0"
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(StudyTsConfirmDelete)" IDYES +2
      Abort
    ${EndIf}
  FunctionEnd
!macroend

# Shows a step in the details list and appends it to %TEMP%\StudyTs-uninstall.log, which keeps the record after
# the window closes (and is the only record of a silent run).
!macro studytsNote TEXT
  DetailPrint `${TEXT}`
  FileOpen $R7 "$TEMP\StudyTs-uninstall.log" a
  FileSeek $R7 0 END
  FileWrite $R7 `${TEXT}$\r$\n`
  FileClose $R7
!macroend

# Runs the helper script with the installed app as plain Node; its output lines go to the details list.
!macro studytsRunHelper ARGS
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1") i'
  System::Call 'Kernel32::SetEnvironmentVariable(t "STUDYTS_UNINSTALL_LOG", t "$TEMP\StudyTs-uninstall.log") i'
  StrCpy $R9 "$INSTDIR\resources\app.asar.unpacked\electron\uninstallHelper.cjs"
  ${IfNot} ${FileExists} $R9
    StrCpy $R9 "$INSTDIR\resources\app\electron\uninstallHelper.cjs"
  ${EndIf}
  !insertmacro studytsNote "$(StudyTsHelperStart)"
  nsExec::Exec `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$R9" ${ARGS}`
  Pop $R8
  !insertmacro studytsNote "$(StudyTsHelperEnd)"
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", p 0) i'
!macroend

# Reads the silent-mode switches. The options page never ran, so the defaults come from here.
!macro studytsSilentOptions
  !insertmacro studytsDefaults
  StrCpy $studytsExport "0"
  StrCpy $studytsForgetMcp "0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_EXPORT=" $R1
  ${IfNot} ${Errors}
    StrCpy $studytsExport "1"
    StrCpy $studytsZip $R1
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_DELETE_LOGS" $R1
  ${IfNot} ${Errors}
  ${AndIf} $R1 == ""
    StrCpy $studytsCleanup "$studytsCleanup,logs"
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_DELETE_CACHE" $R1
  ${IfNot} ${Errors}
  ${AndIf} $R1 == ""
    StrCpy $studytsCleanup "$studytsCleanup,cache"
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_DELETE_COURSES" $R1
  ${IfNot} ${Errors}
  ${AndIf} $R1 == ""
    StrCpy $studytsCleanup "$studytsCleanup,courses"
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_DELETE_SETTINGS" $R1
  ${IfNot} ${Errors}
  ${AndIf} $R1 == ""
    StrCpy $studytsCleanup "$studytsCleanup,settings"
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/STUDYTS_FORGET_MCP" $R1
  ${IfNot} ${Errors}
    StrCpy $studytsForgetMcp "1"
  ${EndIf}
!macroend

!macro customUnInstall
  ${If} ${isUpdated}
    !insertmacro studytsNote "$(StudyTsUpdating)"
  ${Else}
    ${If} ${Silent}
      !insertmacro studytsSilentOptions
    ${Else}
      SetDetailsView show
    ${EndIf}
    StrCpy $studytsSummary "$(StudyTsRemoved)"
    !insertmacro studytsNote "$(StudyTsPreparingRemoval)"
    ${If} $studytsExport == "1"
      !insertmacro studytsNote "$(StudyTsSavingBackup)"
      !insertmacro studytsRunHelper `cleanup "$studytsDataHome" "$studytsCleanup" "$studytsZip"`
    ${ElseIf} $studytsCleanup != ""
      !insertmacro studytsRunHelper `cleanup "$studytsDataHome" "$studytsCleanup"`
    ${Else}
      StrCpy $R8 "0"
    ${EndIf}
    ${If} $R8 != "0"
      SetErrorLevel 1
      Abort "$(StudyTsCleanupError)"
    ${EndIf}
    ${If} $studytsExport == "1"
      StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsSavedBackup)"
    ${EndIf}
    ${If} $studytsCleanup != ""
      StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsCleanupDone)"
    ${Else}
      StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsKeptData)"
    ${EndIf}

    ${If} $studytsForgetMcp == "1"
      !insertmacro studytsNote "$(StudyTsRemovingAi)"
      !insertmacro studytsRunHelper `forget-mcp "$studytsDataHome" "$INSTDIR"`
      ${If} $R8 == "0"
        StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsRemovedAi)"
      ${Else}
        StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsAiCleanupError)"
      ${EndIf}
    ${Else}
      !insertmacro studytsNote "$(StudyTsKeepingAi)"
      StrCpy $studytsSummary "$studytsSummary$\r$\n$(StudyTsKeptAi)"
    ${EndIf}

    !insertmacro studytsNote "$(StudyTsRemovingFiles)"
  ${EndIf}
!macroend

!endif
