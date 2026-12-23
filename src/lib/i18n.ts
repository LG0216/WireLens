import type { UiLang } from "../types/protocol";

export const DEFAULT_DBC_TEXT = `BO_ 256 BMS_Status: 8 BMS
 SG_ PackVoltage : 0|16@1+ (0.1,0) [0|800] "V"
 SG_ PackCurrent : 16|16@1- (0.1,0) [-500|500] "A"
 SG_ PackSOC : 32|8@1+ (0.5,0) [0|100] "%"
 SG_ PackTemp : 40|8@1- (1,0) [-40|125] "°C"

BO_ 512 Motor_Telemetry: 8 MCU
 SG_ MotorRPM : 0|16@1+ (1,0) [0|15000] "rpm"
 SG_ MotorTorque : 16|16@1- (0.1,0) [-400|400] "Nm"
 SG_ InverterTemp : 32|8@1- (1,0) [-40|150] "°C"
`;

export const I18N: Record<
  UiLang,
  {
    connect: string;
    stop: string;
    oscilloscope: string;
    freeze: string;
    resume: string;
    registers: string;
    masterPoll: string;
    autoTab: string;
    decoderTab: string;
    sendTx: string;
    mockMode: string;
    serialMode: string;
    tcpMode: string;
    dbcEditor: string;
    applyDbc: string;
    mqttTopic: string;
    mqttPayload: string;
  }
> = {
  zh: {
    connect: "连接",
    stop: "断开",
    oscilloscope: "实时多通道示波器",
    freeze: "冻结",
    resume: "继续",
    registers: "寄存器",
    masterPoll: "主站/轮询",
    autoTab: "自动化",
    decoderTab: "解码器",
    sendTx: "发送 TX",
    mockMode: "Mock 模拟器 (零硬件)",
    serialMode: "串口 (UART / RS485)",
    tcpMode: "TCP 客户端",
    dbcEditor: "编辑 DBC",
    applyDbc: "应用 DBC",
    mqttTopic: "MQTT 主题",
    mqttPayload: "载荷内容",
  },
  en: {
    connect: "Connect",
    stop: "Stop",
    oscilloscope: "Real-Time Oscilloscope",
    freeze: "Freeze",
    resume: "Resume",
    registers: "Registers",
    masterPoll: "Master / Poll",
    autoTab: "Auto",
    decoderTab: "Decoder",
    sendTx: "Send TX",
    mockMode: "Mock Simulator (No HW)",
    serialMode: "Serial Port (UART/RS485)",
    tcpMode: "TCP Client",
    dbcEditor: "Edit DBC",
    applyDbc: "Apply DBC",
    mqttTopic: "MQTT Topic",
    mqttPayload: "Payload",
  },
};
