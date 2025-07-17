import { useInterval } from "usehooks-ts";
import { useState, useEffect } from 'react';
import axios from 'axios';

const BackendHealthCheck = (props: { url: string }) => {
    const [healthy, setHealthy] = useState(false);
    const backendCheck = () => {
        axios.get(props.url).then((response) => {
            console.log('HEALTH RESPONSE: ', response);
            if (response.status == 200) {
                setHealthy(true);
            }
        })
    }

    // init
    useEffect(() => {
        backendCheck();
    }, []);
    // polling
    useInterval(() => {
        backendCheck();
    }, 5000);

    if (healthy) {
        return (<p>HEALTH CHECK: GOOD</p>);
    }
    else {
        return (<p>HEALTH CHECK: BAD</p>);
    } 
}

export default BackendHealthCheck;
