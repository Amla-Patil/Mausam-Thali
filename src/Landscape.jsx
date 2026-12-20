import snowArt from "./assets/snow.svg";
import rainArt from "./assets/rain.svg";
import nightArt from "./assets/night.svg";
import springArt from "./assets/spring.svg";
import autumnArt from "./assets/autumn.svg";
import sun from "./assets/sun.svg";
import coldArt from "./assets/chilly.svg";
import smogArt from "./assets/inside.svg";
export default function Landscape({ theme }) {
  return (
    <>
      <img
        className="land"
        src={
          {
            snow: snowArt,
            autumn: autumnArt,
            spring: springArt,
            rain: rainArt,
            night: nightArt,
            mist: smogArt,
            cloud: coldArt,
            frost: coldArt,
          }[theme] || sun
        }
        alt=""
      />
      <div className="air near" aria-hidden="true" />
    </>
  );
}
