!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Var DatabasePage
Var DatabasePath
Var DatabaseBrowseButton
Var DatabaseDefaultPath

Function DatabasePageCreate
  StrCpy $DatabaseDefaultPath "$APPDATA\quotation-invoice-desktop"
  IfFileExists "$APPDATA\quotation-invoice-desktop\database-location.txt" 0 +4
    FileOpen $0 "$APPDATA\quotation-invoice-desktop\database-location.txt" r
    FileRead $0 $DatabaseDefaultPath
    FileClose $0
    StrCpy $DatabaseDefaultPath $DatabaseDefaultPath -2
  nsDialogs::Create 1018
  Pop $DatabasePage
  ${If} $DatabasePage == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 28u "เลือกโฟลเดอร์สำหรับเก็บฐานข้อมูล Quotation & Invoice"
  Pop $0
  ${NSD_CreateLabel} 0 24u 100% 28u "เลือกโฟลเดอร์ที่ต้องการเก็บข้อมูล database โปรแกรมจะสร้างไฟล์ quotation-invoice.db ในโฟลเดอร์นี้"
  Pop $0
  ${NSD_CreateText} 0 62u 74% 13u "$DatabaseDefaultPath"
  Pop $DatabasePath
  ${NSD_CreateBrowseButton} 76% 62u 24% 13u "เลือกโฟลเดอร์..."
  Pop $DatabaseBrowseButton
  ${NSD_OnClick} $DatabaseBrowseButton DatabaseBrowse

  nsDialogs::Show
FunctionEnd

Function DatabaseBrowse
  nsDialogs::SelectFolderDialog "เลือกโฟลเดอร์ฐานข้อมูล" $DatabasePath
  Pop $0
  ${If} $0 != error
    ${NSD_SetText} $DatabasePath $0
  ${EndIf}
FunctionEnd

Function DatabasePageLeave
  ${NSD_GetText} $DatabasePath $0
  ${If} $0 == ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "กรุณาเลือกโฟลเดอร์สำหรับเก็บฐานข้อมูล"
    Abort
  ${EndIf}

  CreateDirectory "$APPDATA\quotation-invoice-desktop"
  FileOpen $1 "$APPDATA\quotation-invoice-desktop\database-location.txt" w
  FileWrite $1 "$0$\r$\n"
  FileClose $1
FunctionEnd

Page custom DatabasePageCreate DatabasePageLeave
